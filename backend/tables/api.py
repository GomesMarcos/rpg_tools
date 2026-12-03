"""Tables version endpoint: lets clients detect updated table JSON files."""

import hashlib
from pathlib import Path

from django.conf import settings
from ninja import Router, Schema

router = Router(tags=["tables"])


class TablesVersionSchema(Schema):
    version: str
    file_count: int


def _tables_dir() -> Path:
    configured = getattr(settings, "TABLES_DIR", None)
    if configured:
        return Path(configured)
    return Path(settings.BASE_DIR).parent / "frontend" / "public" / "data" / "tables"


def compute_tables_version(directory: Path) -> tuple[str, int]:
    """Content hash of every ``*.json`` file (names and bytes), order-independent."""
    files = sorted(directory.glob("*.json")) if directory.is_dir() else []
    digest = hashlib.sha256()
    for f in files:
        digest.update(f.name.encode("utf-8") + b"\0")
        digest.update(f.read_bytes() + b"\0")
    return digest.hexdigest(), len(files)


@router.get("/tables/version", response=TablesVersionSchema)
def tables_version(request):
    version, count = compute_tables_version(_tables_dir())
    return {"version": version, "file_count": count}
