from datetime import datetime, timezone
from uuid import uuid4

from django.test import Client
import pytest

from accounts.models import Subscription, User
from campaigns.models import Campaign, Character, JournalEntry, SessionNote

pytestmark = pytest.mark.django_db


@pytest.fixture
def user():
    return User.objects.create_user(username="ann", password="pw-12345")


@pytest.fixture
def client(user):
    c = Client()
    c.force_login(user)
    return c


def test_endpoints_require_auth():
    c = Client()
    assert c.get("/api/campaigns").status_code == 401
    assert c.get(f"/api/campaigns/{uuid4()}").status_code == 401
    assert c.get("/api/subscription").status_code == 401


def test_list_is_owner_scoped(client, user):
    mine = Campaign.objects.create(owner=user, name="Mine")
    other = User.objects.create_user(username="bob", password="pw-12345")
    Campaign.objects.create(owner=other, name="Theirs")
    r = client.get("/api/campaigns")
    assert r.status_code == 200
    assert [c["id"] for c in r.json()] == [str(mine.id)]


def test_detail_returns_full_state(client, user):
    camp = Campaign.objects.create(owner=user, name="C")
    Character.objects.create(
        campaign=camp,
        name="Hero",
        armor_class=5,
        saving_throw=3,
        character_class="Fighter",
        hp=10,
        weapon="Sword",
        physical=1,
        mental=0,
        ability="Brave",
    )
    t1 = datetime(2024, 1, 1, tzinfo=timezone.utc)
    t2 = datetime(2024, 1, 2, tzinfo=timezone.utc)
    SessionNote.objects.create(campaign=camp, text="later", created_at=t2)
    SessionNote.objects.create(campaign=camp, text="earlier", created_at=t1)
    JournalEntry.objects.create(
        campaign=camp, entry_type="ROLL", payload={"v": 4}, created_at=t1
    )
    body = client.get(f"/api/campaigns/{camp.id}").json()
    assert body["name"] == "C" and body["version"] == 1
    assert body["characters"][0]["name"] == "Hero"
    assert [n["text"] for n in body["notes"]] == ["earlier", "later"]
    assert body["journal"][0]["payload"] == {"v": 4}


def test_detail_of_foreign_or_missing_campaign_is_404(client):
    other = User.objects.create_user(username="eve", password="pw-12345")
    foreign = Campaign.objects.create(owner=other, name="F")
    assert client.get(f"/api/campaigns/{foreign.id}").status_code == 404
    assert client.get(f"/api/campaigns/{uuid4()}").status_code == 404


def test_subscription_defaults_to_free(client, user):
    Subscription.objects.filter(user=user).delete()  # missing row -> FREE
    assert client.get("/api/subscription").json() == {
        "plan": "FREE",
        "expansion_pack_ids": [],
    }


def test_subscription_returns_plan_and_packs(client, user):
    # A post_save signal creates the Subscription with the user; update it.
    Subscription.objects.update_or_create(
        user=user, defaults={"plan": "SUPPORTER", "expansion_pack_ids": ["p1"]}
    )
    assert client.get("/api/subscription").json() == {
        "plan": "SUPPORTER",
        "expansion_pack_ids": ["p1"],
    }


def test_tables_version_tracks_content(client, settings, tmp_path):
    settings.TABLES_DIR = tmp_path
    empty = Client().get("/api/tables/version").json()
    assert empty["file_count"] == 0
    (tmp_path / "a.json").write_text("{}")
    v1 = Client().get("/api/tables/version").json()
    assert v1["file_count"] == 1 and v1["version"] != empty["version"]
    (tmp_path / "a.json").write_text('{"x":1}')
    assert Client().get("/api/tables/version").json()["version"] != v1["version"]


def test_malformed_campaign_id_is_422(client):
    assert client.get("/api/campaigns/not-a-uuid").status_code == 422


def test_registered_user_is_free_with_no_unlocked_packs():
    c = Client()
    c.post(
        "/api/auth/register",
        {"username": "newbie", "password": "correct-horse-battery-9"},
        content_type="application/json",
    )
    body = c.get("/api/subscription").json()
    assert body["plan"] == "FREE"
    assert body["expansion_pack_ids"] == []
