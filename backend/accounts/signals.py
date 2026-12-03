from django.conf import settings
from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import Plan, Subscription


@receiver(
    post_save,
    sender=settings.AUTH_USER_MODEL,
    dispatch_uid="accounts_create_default_subscription",
)
def create_default_subscription(sender, instance, created, raw=False, **kwargs):
    if created and not raw:
        Subscription.objects.get_or_create(user=instance, defaults={"plan": Plan.FREE})
