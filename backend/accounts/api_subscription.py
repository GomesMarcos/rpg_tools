"""Subscription endpoint (Design §6, Monetização)."""

from ninja import Router
from ninja.security import django_auth

from sync.schemas import SubscriptionSchema

from .models import Plan, Subscription

router = Router(tags=["subscription"])


@router.get("/subscription", response=SubscriptionSchema, auth=django_auth)
def get_subscription(request):
    """Return the user's plan; a missing subscription is treated as FREE."""
    sub = Subscription.objects.filter(user=request.user).first()
    if sub is None:
        return {"plan": Plan.FREE.value, "expansion_pack_ids": []}
    return {"plan": sub.plan, "expansion_pack_ids": list(sub.expansion_pack_ids or [])}
