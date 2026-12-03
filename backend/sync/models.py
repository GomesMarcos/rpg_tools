from django.conf import settings
from django.db import models


class ProcessedOperation(models.Model):
    """Idempotency ledger: one row per op_id ever processed, scoped to the owning user."""

    class Result(models.TextChoices):
        APPLIED = "APPLIED"
        CONFLICT = "CONFLICT"
        NOOP = "NOOP"

    op_id = models.UUIDField(primary_key=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="processed_operations",
    )
    entity_type = models.CharField(max_length=40)
    entity_id = models.UUIDField()
    applied_at = models.DateTimeField(auto_now_add=True)
    result = models.CharField(max_length=20, choices=Result.choices)

    def __str__(self) -> str:
        return f"{self.op_id} ({self.result})"
