from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from ninja import Field, Schema

OutboxOpType = Literal["UPSERT", "APPEND", "DELETE"]
EntityType = Literal["character", "campaign", "session_note", "journal_entry"]
SyncStatus = Literal["APPLIED", "ALREADY_PROCESSED", "CONFLICT", "REJECTED"]
PlanType = Literal["FREE", "SUPPORTER"]


class OutboxEntryIn(Schema):
    op_id: UUID
    entity_type: EntityType
    entity_id: UUID
    operation: OutboxOpType
    payload: dict[str, Any] | None = None
    base_version: int | None = None  # required for UPSERT on versioned entities
    client_created_at: datetime


class SyncRequest(Schema):
    campaign_id: UUID
    entries: list[OutboxEntryIn]


class SyncEntryResult(Schema):
    op_id: UUID
    status: SyncStatus
    server_version: int | None = None
    server_payload: dict[str, Any] | None = None
    reason: str | None = None


class SyncResponse(Schema):
    results: list[SyncEntryResult]
    server_time: datetime


class CampaignSchema(Schema):
    id: UUID
    name: str
    version: int
    created_at: datetime
    updated_at: datetime


class CharacterSchema(Schema):
    id: UUID
    name: str
    armor_class: int
    saving_throw: int
    character_class: str
    hp: int
    weapon: str
    physical: int
    mental: int
    ability: str
    spells: list[Any] = Field(default_factory=list)
    version: int
    updated_at: datetime


class SessionNoteSchema(Schema):
    id: UUID
    text: str
    created_at: datetime


class JournalEntrySchema(Schema):
    id: UUID
    entry_type: str
    payload: Any
    created_at: datetime


class CampaignDetailSchema(CampaignSchema):
    characters: list[CharacterSchema] = Field(default_factory=list)
    notes: list[SessionNoteSchema] = Field(default_factory=list)
    journal: list[JournalEntrySchema] = Field(default_factory=list)


class SubscriptionSchema(Schema):
    plan: PlanType
    expansion_pack_ids: list[str] = Field(default_factory=list)
