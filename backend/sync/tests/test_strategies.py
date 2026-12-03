from hypothesis import given, settings
from hypothesis import strategies as st

from sync.schemas import OutboxEntryIn, SyncRequest
from sync.tests import strategies as s


@settings(max_examples=50)
@given(s.outbox_entry_batches())
def test_batches_are_valid_and_have_unique_op_ids(entries):
    assert entries
    assert len({e.op_id for e in entries}) == len(entries)
    for e in entries:
        # Round-trip through validation proves the instance is schema-valid.
        assert OutboxEntryIn.model_validate(e.model_dump()) == e
        if e.entity_type in ("session_note", "journal_entry"):
            assert e.operation == "APPEND"


@settings(max_examples=50)
@given(s.sync_requests())
def test_sync_requests_validate(req):
    assert SyncRequest.model_validate(req.model_dump()) == req


@settings(max_examples=30)
@given(
    st.tuples(
        s.campaign_schemas(),
        s.character_schemas(),
        s.session_note_schemas(),
        s.journal_entry_schemas(),
        s.subscription_schemas(),
    )
)
def test_entity_schemas_generate(instances):
    assert len(instances) == 5
