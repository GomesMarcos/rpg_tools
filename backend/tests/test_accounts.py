import pytest

from accounts.models import Plan, Subscription, User

pytestmark = pytest.mark.django_db


def test_user_creation_creates_free_subscription():
    user = User.objects.create_user(username="alice", password="pw-12345")
    subscription = Subscription.objects.get(user=user)
    assert subscription.plan == Plan.FREE
    assert subscription.expansion_pack_ids == []


def test_saving_existing_user_does_not_duplicate_subscription():
    user = User.objects.create_user(username="bob", password="pw-12345")
    user.first_name = "Bob"
    user.save()
    assert Subscription.objects.filter(user=user).count() == 1
