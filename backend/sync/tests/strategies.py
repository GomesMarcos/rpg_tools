"""Hypothesis strategies that generate valid sync schema instances."""

from datetime import UTC, datetime

from hypothesis import strategies as st

from sync.schemas import (
    CampaignSchema,
    CharacterSchema,
    JournalEntrySchema,
    OutboxEntryIn,
    SessionNoteSchema,
    SubscriptionSchema,
    SyncRequest,
)

# Postgres/SQLite-safe text: no NUL, no surrogates.
_text = st.text(
    alphabet=st.characters(blacklist_categories=("Cs", "Cc")), min_size=1, max_size=40
)
_datetimes = st.datetimes(
    min_value=datetime(2000, 1, 1),
    max_value=datetime(2100, 1, 1),
    timezones=st.just(UTC),
)
_small_int = st.integers(min_value=-1000, max_value=1000)
_json_scalars = st.one_of(
    st.none(), st.booleans(), st.integers(-10_000, 10_000), _text
)
_json_payload = st.dictionaries(_text, _json_scalars, max_size=5)

JOURNAL_TYPES = ["ORACLE", "ROLL", "EVENT", "NPC", "NOTE"]


def campaign_payloads():
    return st.fixed_dictionaries({"name": _text.map(lambda s: s[:120])})


def character_payloads():
    return st.fixed_dictionaries(
        {
            "name": _text,
            "armor_class": _small_int,
            "saving_throw": _small_int,
            "character_class": _text,
            "hp": _small_int,
            "weapon": _text,
            "physical": st.integers(-100, 100),
            "mental": st.integers(-100, 100),
            "ability": _text,
            "spells": st.lists(_text, max_size=5),
        }
    )


def session_note_payloads():
    return st.fixed_dictionaries({"text": _text})


def journal_entry_payloads():
    return st.fixed_dictionaries(
        {"entry_type": st.sampled_from(JOURNAL_TYPES), "payload": _json_payload}
    )


@st.composite
def outbox_entries(draw, entity_type=None, entity_id=None):
    """A single valid OutboxEntryIn consistent with its entity type."""
    entity_type = entity_type or draw(
        st.sampled_from(["character", "campaign", "session_note", "journal_entry"])
    )
    entity_id = entity_id or draw(st.uuids())
    if entity_type == "character":
        operation = draw(st.sampled_from(["UPSERT", "DELETE"]))
        payload = draw(character_payloads()) if operation == "UPSERT" else None
        base_version = draw(st.integers(1, 20)) if operation == "UPSERT" else None
    elif entity_type == "campaign":
        operation = "UPSERT"
        payload = draw(campaign_payloads())
        base_version = draw(st.integers(1, 20))
    else:
        operation = "APPEND"
        payload = draw(
            session_note_payloads()
            if entity_type == "session_note"
            else journal_entry_payloads()
        )
        base_version = None
    return OutboxEntryIn(
        op_id=draw(st.uuids()),
        entity_type=entity_type,
        entity_id=entity_id,
        operation=operation,
        payload=payload,
        base_version=base_version,
        client_created_at=draw(_datetimes),
    )


@st.composite
def outbox_entry_batches(draw, min_size=1, max_size=10):
    """A list of valid entries with unique op_id values."""
    entries = draw(
        st.lists(
            outbox_entries(),
            min_size=min_size,
            max_size=max_size,
            unique_by=lambda e: e.op_id,
        )
    )
    return entries


@st.composite
def sync_requests(draw, min_size=1, max_size=10):
    return SyncRequest(
        campaign_id=draw(st.uuids()),
        entries=draw(outbox_entry_batches(min_size=min_size, max_size=max_size)),
    )


@st.composite
def campaign_schemas(draw):
    created = draw(_datetimes)
    return CampaignSchema(
        id=draw(st.uuids()),
        name=draw(campaign_payloads())["name"],
        version=draw(st.integers(1, 100)),
        created_at=created,
        updated_at=created,
    )


@st.composite
def character_schemas(draw):
    return CharacterSchema(
        id=draw(st.uuids()),
        version=draw(st.integers(1, 100)),
        updated_at=draw(_datetimes),
        **draw(character_payloads()),
    )


@st.composite
def session_note_schemas(draw):
    return SessionNoteSchema(
        id=draw(st.uuids()),
        created_at=draw(_datetimes),
        **draw(session_note_payloads()),
    )


@st.composite
def journal_entry_schemas(draw):
    return JournalEntrySchema(
        id=draw(st.uuids()),
        created_at=draw(_datetimes),
        **draw(journal_entry_payloads()),
    )


def subscription_schemas():
    return st.builds(
        SubscriptionSchema,
        plan=st.sampled_from(["FREE", "SUPPORTER"]),
        expansion_pack_ids=st.lists(_text, max_size=5),
    )
