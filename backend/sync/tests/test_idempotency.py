"""Property 12: resending the same outbox batch never duplicates nor loses effect.

Feature: solo-rpg-offline-app, Property 12: Reenviar o mesmo lote de operações
da outbox nunca duplica nem perde efeito (idempotência por ``opId``).

**Validates: Design Property 12 (Requirement 18.1, provisional)**
"""

import json
import uuid

from django.contrib.auth import get_user_model
from django.test import Client
from hypothesis import HealthCheck, given, settings
from hypothesis.extra.django import TestCase

from campaigns.models import Campaign, Character, JournalEntry, SessionNote
from sync.models import ProcessedOperation
from sync.tests.strategies import outbox_entry_batches


def _snapshot() -> dict:
    """Full DB state relevant to sync, in a comparable form."""
    return {
        "campaigns": sorted(
            Campaign.objects.values_list("id", "owner_id", "name", "version"),
            key=str,
        ),
        "characters": sorted(
            Character.objects.values_list(
                "id", "campaign_id", "name", "hp", "version", "spells"
            ),
            key=str,
        ),
        "notes": sorted(
            SessionNote.objects.values_list("id", "campaign_id", "text", "created_at"),
            key=str,
        ),
        "journal": sorted(
            JournalEntry.objects.values_list(
                "id", "campaign_id", "entry_type", "created_at"
            ),
            key=str,
        ),
        "ops": sorted(
            ProcessedOperation.objects.values_list(
                "op_id", "entity_type", "entity_id", "result"
            ),
            key=str,
        ),
    }


class SyncIdempotencyTests(TestCase):
    @settings(
        max_examples=100,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.data_too_large],
    )
    @given(batch=outbox_entry_batches(min_size=1, max_size=10))
    def test_resending_batch_is_idempotent(self, batch):
        user = get_user_model().objects.create_user(
            username=f"u-{uuid.uuid4().hex[:12]}", password="x"
        )
        client = Client()
        client.force_login(user)
        campaign_id = uuid.uuid4()
        # Make campaign entries target the campaign being synced and ensure
        # the campaign exists first so other entity types can be applied.
        entries = [
            e.model_copy(update={"entity_id": campaign_id})
            if e.entity_type == "campaign"
            else e
            for e in batch
        ]
        Campaign.objects.create(id=campaign_id, owner=user, name="base")
        body = json.dumps(
            {
                "campaign_id": str(campaign_id),
                "entries": [e.model_dump(mode="json") for e in entries],
            }
        )

        first = client.post("/api/sync", body, content_type="application/json")
        assert first.status_code == 200, first.content
        first_results = {r["op_id"]: r for r in first.json()["results"]}
        state_after_first = _snapshot()

        applied_ids = {
            op
            for op, r in first_results.items()
            if r["status"] in ("APPLIED", "CONFLICT")
        }
        # Each op_id is recorded at most once.
        recorded = list(ProcessedOperation.objects.values_list("op_id", flat=True))
        assert len(recorded) == len(set(recorded))
        assert {str(o) for o in recorded} == applied_ids

        for _ in range(2):
            again = client.post("/api/sync", body, content_type="application/json")
            assert again.status_code == 200, again.content
            for r in again.json()["results"]:
                prev = first_results[r["op_id"]]
                if prev["status"] in ("APPLIED", "CONFLICT"):
                    assert r["status"] == "ALREADY_PROCESSED"
                else:  # REJECTED leaves no trace and is rejected again
                    assert r["status"] == prev["status"] == "REJECTED"
            assert _snapshot() == state_after_first
