from uuid import uuid4

from django.test import Client
import pytest

from accounts.models import User
from campaigns.models import Campaign, Character, JournalEntry, SessionNote
from sync.models import ProcessedOperation

pytestmark = pytest.mark.django_db

URL = "/api/sync"

CHAR = {
    "name": "Hero",
    "armor_class": 5,
    "saving_throw": 7,
    "character_class": "Fighter",
    "hp": 10,
    "weapon": "Sword",
    "physical": 1,
    "mental": 0,
    "ability": "Tough",
}


def entry(
    entity_type,
    entity_id,
    payload,
    base_version=None,
    op="UPSERT",
    at="2024-01-01T00:00:00Z",
):
    return {
        "op_id": str(uuid4()),
        "entity_type": entity_type,
        "entity_id": str(entity_id),
        "operation": op,
        "payload": payload,
        "base_version": base_version,
        "client_created_at": at,
    }


def post(client, campaign_id, entries):
    resp = client.post(
        URL,
        data={"campaign_id": str(campaign_id), "entries": entries},
        content_type="application/json",
    )
    return resp


@pytest.fixture
def user():
    return User.objects.create_user(username="alice", password="pw-12345")


@pytest.fixture
def client(user):
    c = Client()
    c.force_login(user)
    return c


@pytest.fixture
def campaign(user):
    return Campaign.objects.create(owner=user, name="C")


def test_requires_auth(campaign):
    assert post(Client(), campaign.id, []).status_code == 401


def test_versioned_upsert_conflict_and_idempotency(client, campaign):
    cid = uuid4()
    create = entry("character", cid, CHAR)
    r = post(client, campaign.id, [create]).json()["results"][0]
    assert (r["status"], r["server_version"]) == ("APPLIED", 1)

    # replay -> ALREADY_PROCESSED, no change
    assert (
        post(client, campaign.id, [create]).json()["results"][0]["status"]
        == "ALREADY_PROCESSED"
    )

    upd = entry("character", cid, {**CHAR, "hp": 3}, base_version=1)
    r = post(client, campaign.id, [upd]).json()["results"][0]
    assert (r["status"], r["server_version"]) == ("APPLIED", 2)

    stale = entry("character", cid, {**CHAR, "hp": 99}, base_version=1)
    r = post(client, campaign.id, [stale]).json()["results"][0]
    assert r["status"] == "CONFLICT"
    assert r["server_version"] == 2
    assert r["server_payload"]["hp"] == 3
    assert Character.objects.get(pk=cid).hp == 3
    assert ProcessedOperation.objects.get(op_id=stale["op_id"]).result == "CONFLICT"


def test_campaign_upsert_bumps_version(client, campaign):
    e = entry("campaign", campaign.id, {"name": "New"}, base_version=1)
    r = post(client, campaign.id, [e]).json()["results"][0]
    assert (r["status"], r["server_version"]) == ("APPLIED", 2)
    campaign.refresh_from_db()
    assert campaign.name == "New"


def test_append_only_entities_always_insert(client, campaign):
    n1, n2 = uuid4(), uuid4()
    entries = [
        entry(
            "session_note", n2, {"text": "same"}, op="APPEND", at="2024-01-02T00:00:00Z"
        ),
        entry(
            "session_note", n1, {"text": "same"}, op="APPEND", at="2024-01-01T00:00:00Z"
        ),
        entry(
            "journal_entry",
            uuid4(),
            {"entry_type": "ROLL", "payload": {"t": 4}},
            op="APPEND",
        ),
    ]
    results = post(client, campaign.id, entries).json()["results"]
    assert [r["status"] for r in results] == ["APPLIED"] * 3
    assert SessionNote.objects.filter(campaign=campaign).count() == 2
    assert JournalEntry.objects.filter(campaign=campaign).count() == 1


def test_invalid_payload_is_rejected_and_not_recorded(client, campaign):
    bad = entry("character", uuid4(), {"name": "x"})
    r = post(client, campaign.id, [bad]).json()["results"][0]
    assert r["status"] == "REJECTED"
    assert not ProcessedOperation.objects.filter(op_id=bad["op_id"]).exists()


def test_other_users_campaign_is_not_writable(client):
    other = User.objects.create_user(username="eve", password="pw-12345")
    foreign = Campaign.objects.create(owner=other, name="F")
    e = entry("session_note", uuid4(), {"text": "hi"}, op="APPEND")
    r = post(client, foreign.id, [e]).json()["results"][0]
    assert r["status"] == "REJECTED"
    assert not SessionNote.objects.exists()
    c = entry("campaign", foreign.id, {"name": "hacked"}, base_version=1)
    assert post(client, foreign.id, [c]).json()["results"][0]["status"] == "REJECTED"
    foreign.refresh_from_db()
    assert foreign.name == "F"


def test_malformed_envelope_is_422(client):
    r = client.post(
        URL, data={"entries": "nope"}, content_type="application/json"
    )
    assert r.status_code == 422
    r = client.post(
        URL,
        data={"campaign_id": "not-a-uuid", "entries": []},
        content_type="application/json",
    )
    assert r.status_code == 422
