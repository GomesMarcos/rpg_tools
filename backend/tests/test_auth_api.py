from django.test import Client
import pytest

pytestmark = pytest.mark.django_db

STRONG = "correct-horse-battery-9"


def post(client, path, data):
    return client.post(path, data, content_type="application/json")


def test_register_creates_user_and_session():
    c = Client()
    r = post(c, "/api/auth/register", {"username": "alice", "password": STRONG})
    assert r.status_code == 201
    assert r.json()["username"] == "alice"
    assert "sessionid" in c.cookies
    assert "password" not in r.json()


def test_register_invalid_payload_is_422():
    c = Client()
    assert post(c, "/api/auth/register", {"username": "x"}).status_code == 422
    assert (
        post(
            c, "/api/auth/register", {"username": "bad name!", "password": STRONG}
        ).status_code
        == 422
    )


def test_register_weak_password_is_422():
    r = post(Client(), "/api/auth/register", {"username": "bob", "password": "123"})
    assert r.status_code == 422


def test_register_duplicate_is_409():
    post(Client(), "/api/auth/register", {"username": "carol", "password": STRONG})
    r = post(Client(), "/api/auth/register", {"username": "carol", "password": STRONG})
    assert r.status_code == 409


def test_login_success_and_failure():
    post(Client(), "/api/auth/register", {"username": "dave", "password": STRONG})
    c = Client()
    ok = post(c, "/api/auth/login", {"username": "dave", "password": STRONG})
    assert ok.status_code == 200 and "sessionid" in c.cookies
    bad = post(Client(), "/api/auth/login", {"username": "dave", "password": "nope"})
    assert bad.status_code == 401


def test_login_invalid_payload_is_422():
    assert post(Client(), "/api/auth/login", {"username": "dave"}).status_code == 422
