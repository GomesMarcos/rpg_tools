from uuid import uuid4

from django.conf import settings
from django.db import models


class Campaign(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="campaigns",
    )
    name = models.CharField(max_length=120)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    # Optimistic versioning for conflict resolution.
    version = models.PositiveIntegerField(default=1)

    def __str__(self) -> str:
        return self.name


class Character(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    campaign = models.ForeignKey(
        Campaign, on_delete=models.CASCADE, related_name="characters"
    )
    name = models.CharField(max_length=120)
    armor_class = models.IntegerField()
    saving_throw = models.IntegerField()
    character_class = models.CharField(max_length=40)
    hp = models.IntegerField()
    weapon = models.CharField(max_length=80)
    physical = models.SmallIntegerField()
    mental = models.SmallIntegerField()
    ability = models.CharField(max_length=80)
    spells = models.JSONField(default=list, blank=True)
    version = models.PositiveIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return self.name


class SessionNote(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    campaign = models.ForeignKey(
        Campaign, on_delete=models.CASCADE, related_name="notes"
    )
    text = models.TextField()
    # Client-assigned; append-only ordering.
    created_at = models.DateTimeField()

    def __str__(self) -> str:
        return f"Note {self.id}"


class JournalEntry(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    campaign = models.ForeignKey(
        Campaign, on_delete=models.CASCADE, related_name="journal"
    )
    # ORACLE, ROLL, EVENT, NPC, NOTE
    entry_type = models.CharField(max_length=20)
    payload = models.JSONField()
    # Client-assigned; append-only ordering.
    created_at = models.DateTimeField()

    def __str__(self) -> str:
        return f"{self.entry_type} {self.id}"
