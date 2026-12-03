"""Sync push endpoint (outbox -> server), idempotent by ``op_id``.

Design §3.1 (sync/api.py) and §3.3 (Push, Idempotência, Resolução de conflito).
"""

from typing import Any
from uuid import UUID

from django.db import transaction
from django.utils import timezone
from ninja import Field, Router, Schema
from ninja.security import django_auth
from pydantic import ValidationError

from campaigns.models import Campaign, Character, JournalEntry, SessionNote

from .models import ProcessedOperation
from .schemas import (
    CampaignSchema,
    CharacterSchema,
    OutboxEntryIn,
    SyncEntryResult,
    SyncRequest,
    SyncResponse,
)

router = Router(tags=["sync"])

_INT32 = 2_147_483_647
_SMALL = 32_767


class CampaignPayload(Schema):
    name: str = Field(min_length=1, max_length=120)


class CharacterPayload(Schema):
    name: str = Field(min_length=1, max_length=120)
    armor_class: int = Field(ge=-_INT32, le=_INT32)
    saving_throw: int = Field(ge=-_INT32, le=_INT32)
    character_class: str = Field(max_length=40)
    hp: int = Field(ge=-_INT32, le=_INT32)
    weapon: str = Field(max_length=80)
    physical: int = Field(ge=-_SMALL, le=_SMALL)
    mental: int = Field(ge=-_SMALL, le=_SMALL)
    ability: str = Field(max_length=80)
    spells: list[Any] = Field(default_factory=list)


class SessionNotePayload(Schema):
    text: str


class JournalEntryPayload(Schema):
    entry_type: str = Field(min_length=1, max_length=20)
    payload: Any


class _Rejected(Exception):
    """Entry cannot be applied; nothing is recorded for its op_id."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


def _validate(model: type[Schema], payload: dict[str, Any] | None):
    if payload is None:
        raise _Rejected("payload is required")
    try:
        return model.model_validate(payload)
    except ValidationError as exc:
        raise _Rejected(f"invalid payload: {exc.error_count()} error(s)") from exc


def _record(user, entry: OutboxEntryIn, result: str) -> None:
    ProcessedOperation.objects.create(
        op_id=entry.op_id,
        user=user,
        entity_type=entry.entity_type,
        entity_id=entry.entity_id,
        result=result,
    )


def _applied(user, entry: OutboxEntryIn, version: int | None = None) -> SyncEntryResult:
    _record(user, entry, ProcessedOperation.Result.APPLIED)
    return SyncEntryResult(op_id=entry.op_id, status="APPLIED", server_version=version)


def _conflict(user, entry: OutboxEntryIn, obj, schema) -> SyncEntryResult:
    _record(user, entry, ProcessedOperation.Result.CONFLICT)
    return SyncEntryResult(
        op_id=entry.op_id,
        status="CONFLICT",
        server_version=obj.version,
        server_payload=schema.from_orm(obj).model_dump(mode="json"),
    )


def _check_versioned_op(entry: OutboxEntryIn) -> None:
    if entry.operation != "UPSERT":
        raise _Rejected(
            f"operation {entry.operation} not supported for {entry.entity_type}"
        )


def _base_matches(entry: OutboxEntryIn, current: int) -> bool:
    return entry.base_version == current


def _creation_allowed(entry: OutboxEntryIn) -> bool:
    return entry.base_version in (None, 0)


def _apply_campaign(user, campaign_id: UUID, entry: OutboxEntryIn) -> SyncEntryResult:
    _check_versioned_op(entry)
    if entry.entity_id != campaign_id:
        raise _Rejected("campaign entity_id must match campaign_id")
    data = _validate(CampaignPayload, entry.payload)

    existing = Campaign.objects.select_for_update().filter(pk=campaign_id).first()
    if existing is None:
        if not _creation_allowed(entry):
            raise _Rejected("unknown campaign for the given base_version")
        Campaign.objects.create(id=campaign_id, owner=user, name=data.name)
        return _applied(user, entry, 1)
    if existing.owner_id != user.pk:
        raise _Rejected("campaign not found")
    if not _base_matches(entry, existing.version):
        return _conflict(user, entry, existing, CampaignSchema)
    existing.name = data.name
    existing.version += 1
    existing.save()
    return _applied(user, entry, existing.version)


def _owned_campaign(user, campaign_id: UUID) -> Campaign:
    campaign = Campaign.objects.filter(pk=campaign_id, owner=user).first()
    if campaign is None:
        raise _Rejected("campaign not found")
    return campaign


def _apply_character(user, campaign_id: UUID, entry: OutboxEntryIn) -> SyncEntryResult:
    _check_versioned_op(entry)
    data = _validate(CharacterPayload, entry.payload)
    campaign = _owned_campaign(user, campaign_id)

    existing = Character.objects.select_for_update().filter(pk=entry.entity_id).first()
    fields = data.model_dump()
    if existing is None:
        if not _creation_allowed(entry):
            raise _Rejected("unknown character for the given base_version")
        Character.objects.create(id=entry.entity_id, campaign=campaign, **fields)
        return _applied(user, entry, 1)
    if existing.campaign_id != campaign.pk:
        raise _Rejected("character not found")
    if not _base_matches(entry, existing.version):
        return _conflict(user, entry, existing, CharacterSchema)
    for key, value in fields.items():
        setattr(existing, key, value)
    existing.version += 1
    existing.save()
    return _applied(user, entry, existing.version)


def _apply_append_only(
    user, campaign_id: UUID, entry: OutboxEntryIn, model, payload_model
) -> SyncEntryResult:
    if entry.operation not in ("APPEND", "UPSERT"):
        raise _Rejected(
            f"operation {entry.operation} not supported for {entry.entity_type}"
        )
    data = _validate(payload_model, entry.payload)
    campaign = _owned_campaign(user, campaign_id)
    if model.objects.filter(pk=entry.entity_id).exists():
        raise _Rejected("entity id already exists")
    model.objects.create(
        id=entry.entity_id,
        campaign=campaign,
        created_at=entry.client_created_at,
        **data.model_dump(),
    )
    return _applied(user, entry)


def _apply_entry(user, campaign_id: UUID, entry: OutboxEntryIn) -> SyncEntryResult:
    existing_op = ProcessedOperation.objects.filter(pk=entry.op_id).first()
    if existing_op is not None:
        if existing_op.user_id != user.pk:
            raise _Rejected("op_id already used")
        return SyncEntryResult(op_id=entry.op_id, status="ALREADY_PROCESSED")

    if entry.entity_type == "campaign":
        return _apply_campaign(user, campaign_id, entry)
    if entry.entity_type == "character":
        return _apply_character(user, campaign_id, entry)
    if entry.entity_type == "session_note":
        return _apply_append_only(
            user, campaign_id, entry, SessionNote, SessionNotePayload
        )
    return _apply_append_only(
        user, campaign_id, entry, JournalEntry, JournalEntryPayload
    )


@router.post("/sync", response=SyncResponse, auth=django_auth)
def sync_outbox(request, payload: SyncRequest) -> SyncResponse:
    """Apply an outbox batch atomically.

    Per entry: ALREADY_PROCESSED if the op_id was seen; versioned entities
    (campaign, character) apply only when ``base_version`` matches, otherwise
    CONFLICT; append-only entities (session_note, journal_entry) always insert.
    A ProcessedOperation row is written for APPLIED and CONFLICT results only.
    Invalid entries are REJECTED and leave no trace, so they can be resent fixed.
    """
    user = request.user
    results: dict[int, SyncEntryResult] = {}
    # Stable sort keeps the client order for equal timestamps.
    order = sorted(
        range(len(payload.entries)), key=lambda i: payload.entries[i].client_created_at
    )

    with transaction.atomic():
        for i in order:
            entry = payload.entries[i]
            try:
                with (
                    transaction.atomic()
                ):  # savepoint: a rejection leaves no partial writes
                    results[i] = _apply_entry(user, payload.campaign_id, entry)
            except _Rejected as exc:
                results[i] = SyncEntryResult(
                    op_id=entry.op_id, status="REJECTED", reason=exc.reason
                )

    return SyncResponse(
        results=[results[i] for i in range(len(payload.entries))],
        server_time=timezone.now(),
    )
