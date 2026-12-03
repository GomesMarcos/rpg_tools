"""Property 13: versioned reconciliation never silently loses a write.

Feature: solo-rpg-offline-app, Property 13: A reconciliacao de entidades
versionadas nunca perde uma escrita silenciosamente.

**Validates: Design Property 13 (Requirement 18.2, provisional)**
"""

import json
import uuid

from django.contrib.auth import get_user_model
from django.test import Client
from hypothesis import HealthCheck, given, settings, strategies as st
from hypothesis.extra.django import TestCase

from campaigns.models import Campaign, Character
from sync.models import ProcessedOperation
from sync.tests.strategies import campaign_payloads, character_payloads

_CHARACTER_FIELDS = [
    "name",
    "armor_class",
    "saving_throw",
    "character_class",
    "hp",
    "weapon",
    "physical",
    "mental",
    "ability",
    "spells",
]


def _stored(entity_type: str, entity_id) -> tuple[int, dict]:
    if entity_type == "campaign":
        obj = Campaign.objects.get(pk=entity_id)
        return obj.version, {"name": obj.name}
    obj = Character.objects.get(pk=entity_id)
    return obj.version, {f: getattr(obj, f) for f in _CHARACTER_FIELDS}


@st.composite
def upsert_sequences(draw):
    entity_type = draw(st.sampled_from(["campaign", "character"]))
    payloads = (
        campaign_payloads() if entity_type == "campaign" else character_payloads()
    )
    # base_versions deliberately diverge: some match the server, some do not.
    steps = draw(
        st.lists(
            st.tuples(payloads, st.integers(0, 8)),
            min_size=1,
            max_size=10,
        )
    )
    return entity_type, steps


class VersionedReconciliationTests(TestCase):
    @settings(
        max_examples=100,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.data_too_large],
    )
    @given(seq=upsert_sequences())
    def test_no_write_is_silently_lost(self, seq):
        entity_type, steps = seq
        user = get_user_model().objects.create_user(
            username=f"u-{uuid.uuid4().hex[:12]}", password="x"
        )
        client = Client()
        client.force_login(user)
        campaign_id = uuid.uuid4()
        if entity_type == "campaign":
            entity_id = campaign_id
        else:
            entity_id = uuid.uuid4()
            Campaign.objects.create(id=campaign_id, owner=user, name="base")

        def push(payload, base_version):
            op_id = uuid.uuid4()
            body = json.dumps(
                {
                    "campaign_id": str(campaign_id),
                    "entries": [
                        {
                            "op_id": str(op_id),
                            "entity_type": entity_type,
                            "entity_id": str(entity_id),
                            "operation": "UPSERT",
                            "payload": payload,
                            "base_version": base_version,
                            "client_created_at": "2024-01-01T00:00:00Z",
                        }
                    ],
                }
            )
            resp = client.post("/api/sync", body, content_type="application/json")
            assert resp.status_code == 200, resp.content
            (result,) = resp.json()["results"]
            assert result["op_id"] == str(op_id)
            return op_id, result

        # Create the entity first (base_version None -> version 1), so the
        # drawn base_versions are tested against an existing server version.
        first_payload = steps[0][0]
        op_id, result = push(first_payload, None)
        assert result["status"] == "APPLIED"
        assert result["server_version"] == 1
        expected_version = 1
        expected_payload = first_payload

        applied = 1
        conflicts = 0
        for payload, base_version in steps:
            before = _stored(entity_type, entity_id)
            assert before == (expected_version, expected_payload)
            op_id, result = push(payload, base_version)
            after = _stored(entity_type, entity_id)

            if base_version == expected_version:
                assert result["status"] == "APPLIED"
                expected_version += 1
                expected_payload = payload
                applied += 1
                assert result["server_version"] == expected_version
                assert after == (expected_version, payload)
            else:
                assert result["status"] == "CONFLICT"
                conflicts += 1
                # Server state reported to the client and left untouched.
                assert result["server_version"] == before[0]
                server_payload = result["server_payload"]
                for key, value in before[1].items():
                    assert server_payload[key] == value
                assert after == before
            # Every write has an explicit, recorded outcome.
            assert ProcessedOperation.objects.get(op_id=op_id).result in (
                ProcessedOperation.Result.APPLIED,
                ProcessedOperation.Result.CONFLICT,
            )

        # Version bumped exactly once per applied write; nothing else changed it.
        assert expected_version == applied
        assert applied + conflicts == len(steps) + 1
        assert ProcessedOperation.objects.count() == len(steps) + 1
        assert _stored(entity_type, entity_id) == (expected_version, expected_payload)
