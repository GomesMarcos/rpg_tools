"""Property 14: append-only reconciliation keeps every entry and chronological order.

Feature: solo-rpg-offline-app, Property 14: A reconciliação append-only
mantém todas as entradas e a ordem cronológica na leitura.

**Validates: Requirements 14.4; Design Property 14 (Requirement 18.3, provisional)**
"""

from datetime import datetime
import json
import uuid

from django.contrib.auth import get_user_model
from django.test import Client
from hypothesis import HealthCheck, given, settings, strategies as st
from hypothesis.extra.django import TestCase

from campaigns.models import Campaign, JournalEntry, SessionNote
from sync.schemas import OutboxEntryIn
from sync.tests.strategies import outbox_entries


@st.composite
def append_only_entries(draw):
    """Distinct append-only entries (unique op_id and entity_id), in arbitrary arrival order."""
    entries = draw(
        st.lists(
            st.one_of(
                outbox_entries(entity_type="session_note"),
                outbox_entries(entity_type="journal_entry"),
            ),
            min_size=1,
            max_size=10,
            unique_by=(lambda e: e.op_id, lambda e: e.entity_id),
        )
    )
    return draw(st.permutations(entries))


def _parse(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


class AppendOnlyReconciliationTests(TestCase):
    @settings(
        max_examples=100,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.data_too_large],
    )
    @given(entries=append_only_entries(), data=st.data())
    def test_every_entry_kept_and_read_chronologically(self, entries, data):
        user = get_user_model().objects.create_user(
            username=f"u-{uuid.uuid4().hex[:12]}", password="x"
        )
        client = Client()
        client.force_login(user)
        campaign = Campaign.objects.create(owner=user, name="base")

        # Arrival order is arbitrary and may be split across several pushes.
        cut = data.draw(st.integers(0, len(entries)))
        for chunk in (entries[:cut], entries[cut:]):
            if not chunk:
                continue
            body = json.dumps(
                {
                    "campaign_id": str(campaign.id),
                    "entries": [e.model_dump(mode="json") for e in chunk],
                }
            )
            resp = client.post("/api/sync", body, content_type="application/json")
            assert resp.status_code == 200, resp.content
            assert all(r["status"] == "APPLIED" for r in resp.json()["results"])

        # Nothing overwritten nor deduplicated: one stored row per entry.
        notes: list[OutboxEntryIn] = [
            e for e in entries if e.entity_type == "session_note"
        ]
        journal: list[OutboxEntryIn] = [
            e for e in entries if e.entity_type == "journal_entry"
        ]
        assert SessionNote.objects.filter(campaign=campaign).count() == len(notes)
        assert JournalEntry.objects.filter(campaign=campaign).count() == len(journal)

        detail = client.get(f"/api/campaigns/{campaign.id}")
        assert detail.status_code == 200, detail.content
        body = detail.json()

        for key, sent in (("notes", notes), ("journal", journal)):
            read = body[key]
            assert {r["id"] for r in read} == {str(e.entity_id) for e in sent}
            stamps = [_parse(r["created_at"]) for r in read]
            assert stamps == sorted(stamps)
            # The JSON encoder truncates to milliseconds; compare at that precision.
            expected = sorted(
                e.client_created_at.replace(
                    microsecond=e.client_created_at.microsecond // 1000 * 1000
                )
                for e in sent
            )
            assert stamps == expected
