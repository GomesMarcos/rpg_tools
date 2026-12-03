from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """Custom user model; kept minimal so it can be extended without a migration swap."""


class Plan(models.TextChoices):
    FREE = "FREE", "Free"
    SUPPORTER = "SUPPORTER", "Supporter"


class Subscription(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="subscription",
    )
    plan = models.CharField(max_length=20, choices=Plan.choices, default=Plan.FREE)
    expansion_pack_ids = models.JSONField(default=list, blank=True)

    def __str__(self) -> str:
        return f"{self.user} ({self.plan})"
