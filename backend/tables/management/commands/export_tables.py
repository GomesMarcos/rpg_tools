"""Export the random tables and name lists as versioned JSON for the frontend.

Usage: ``python manage.py export_tables [--output-dir DIR]``

Every table is validated for full coverage (no gaps, no overlaps) for d6, 2d6
and D66 before anything is written. Any problem aborts the command and no file
is touched.
"""

from __future__ import annotations

import importlib
import json
import tempfile
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from tables import source_data as sd

FORMAT_VERSION = 1

DICE_RANGES = {
    "d6": list(range(1, 7)),
    "2d6": list(range(2, 13)),
    "d66": [t * 10 + u for t in range(1, 7) for u in range(1, 7)],
}

NAME_LOCALES = {"fr_FR": "fr_FR", "it_IT": "it_IT", "en": "en", "pt_BR": "pt_BR"}


class TableValidationError(ValueError):
    """Raised when a table has gaps, overlaps or out-of-range values."""


def validate_table(name: str, dice: str, entries: list[dict]) -> None:
    """Ensure every valid value of ``dice`` is covered exactly once."""
    if dice not in DICE_RANGES:
        raise TableValidationError(f"{name}: unknown dice type '{dice}'")
    valid = DICE_RANGES[dice]
    valid_set = set(valid)
    seen: dict[int, int] = {}
    for idx, entry in enumerate(entries):
        lo, hi = entry.get("min"), entry.get("max")
        if not isinstance(lo, int) or not isinstance(hi, int) or lo > hi:
            raise TableValidationError(
                f"{name}: entry {idx} has invalid range {lo}-{hi}"
            )
        for value in (v for v in valid if lo <= v <= hi):
            if value in seen:
                raise TableValidationError(
                    f"{name}: overlap at {value} (entries {seen[value]} and {idx})"
                )
            seen[value] = idx
        # endpoints must themselves be valid dice values (e.g. no 17 in D66)
        if lo not in valid_set or hi not in valid_set:
            raise TableValidationError(
                f"{name}: entry {idx} range {lo}-{hi} is outside valid {dice} values"
            )
    gaps = [v for v in valid if v not in seen]
    if gaps:
        raise TableValidationError(f"{name}: gap, no entry for {dice} values {gaps}")


def _table(name: str, dice: str, entries: list[dict], **extra) -> dict:
    validate_table(name, dice, entries)
    return {"dice": dice, "entries": entries, **extra}


def _document(
    file_id: str, source: str, page: int | str, title: str, tables: dict
) -> dict:
    return {
        "formatVersion": FORMAT_VERSION,
        "id": file_id,
        "meta": {"source": source, "page": page, "title": title, "author": "Wyrdlands"},
        "tables": tables,
    }


def build_vrzzn_documents() -> dict[str, dict]:
    docs: dict[str, dict] = {}

    docs["events"] = _document(
        "events",
        sd.VRZZN,
        2,
        "Evento D66",
        {"events": _table("events", "d66", sd.events_entries())},
    )

    columns = {}
    for col, words in sd.RANDOM_WORDS.items():
        columns[col] = _table(f"random_words[{col}]", "d66", sd.single_entries(words))
    docs["random_words"] = _document(
        "random_words",
        sd.VRZZN,
        3,
        "Palavras aleatórias",
        {
            "columnSelector": _table(
                "random_words.columnSelector",
                "d6",
                [
                    {"min": 1, "max": 2, "text": "1-2"},
                    {"min": 3, "max": 4, "text": "3-4"},
                    {"min": 5, "max": 6, "text": "5-6"},
                ],
            ),
            "columns": columns,
        },
    )

    npc_tables = {
        key: _table(f"npc.{key}", "d66", sd.pair_entries(texts), title=title, page=page)
        for key, (title, texts, page) in sd.NPC_TABLES.items()
    }
    docs["npc"] = _document("npc", sd.VRZZN, "4-5", "Gerador de NPC D66", npc_tables)

    hook_tables = {
        key: _table(f"story_hooks.{key}", "d66", sd.pair_entries(texts), title=title)
        for key, (title, texts) in sd.HOOK_TABLES.items()
    }
    docs["story_hooks"] = _document(
        "story_hooks", sd.VRZZN, 6, "Ganchos de história D66", hook_tables
    )

    docs["weather"] = _document(
        "weather",
        sd.VRZZN,
        7,
        "Gerador de clima D66",
        {"weather": _table("weather", "d66", sd.single_entries(sd.WEATHER))},
    )
    return docs


def build_classic_roll_document() -> dict:
    return _document(
        "classic_roll",
        sd.CLASSIC_ROLL,
        "9-10",
        "Tabelas de criação de personagem",
        {
            "attributeModifier": _table(
                "classic_roll.attributeModifier", "2d6", sd.ATTRIBUTE_MODIFIER, page=9
            ),
            "weapons": _table("classic_roll.weapons", "d6", sd.WEAPONS, page=10),
            "armor": _table("classic_roll.armor", "2d6", sd.ARMOR, page=10),
            "startingSavingThrow": 9,
        },
    )


def _name_list(values) -> list[str]:
    return sorted({str(v).strip() for v in values if str(v).strip()})


def build_names_document() -> dict:
    """Name lists from the Faker locales used by ``character_names_creator.py``
    and adventure title pools from ``adventure_names.py``."""
    # Imported for traceability: the locales mirror those in the creator script.
    import adventure_names

    locales = {}
    for key, locale in NAME_LOCALES.items():
        provider = importlib.import_module(f"faker.providers.person.{locale}").Provider
        first = _name_list(provider.first_names)
        last = _name_list(provider.last_names)
        if not first or not last:
            raise CommandError(f"No names available for locale {key}")
        locales[key] = {"firstNames": first, "lastNames": last}

    themes = {
        theme: {
            field: list(getattr(pool, field))
            for field in (
                "nouns_m",
                "nouns_f",
                "adjectives_m",
                "adjectives_f",
                "places_m",
                "places_f",
                "concepts",
            )
        }
        for theme, pool in adventure_names.THEMES.items()
    }
    return {
        "formatVersion": FORMAT_VERSION,
        "id": "names",
        "meta": {
            "source": "faker / adventure_names.py",
            "page": None,
            "title": "Listas de nomes e títulos de aventura",
        },
        "locales": locales,
        "adventureThemes": themes,
    }


def _default_output_dir() -> Path:
    configured = getattr(settings, "TABLES_DIR", None)
    if configured:
        return Path(configured)
    return Path(settings.BASE_DIR).parent / "frontend" / "public" / "data" / "tables"


def _dump(doc: dict) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=False) + "\n"


class Command(BaseCommand):
    help = "Export versioned random-table and name JSON files for the frontend."

    def add_arguments(self, parser):
        parser.add_argument(
            "--output-dir",
            default=None,
            help="Destination directory (default: frontend/public/data/tables).",
        )

    def handle(self, *args, **options):
        out_dir = (
            Path(options["output_dir"])
            if options["output_dir"]
            else _default_output_dir()
        )

        try:
            documents = build_vrzzn_documents()
            documents["classic_roll"] = build_classic_roll_document()
        except TableValidationError as exc:
            raise CommandError(f"Table validation failed: {exc}") from exc
        documents["names"] = build_names_document()

        # Everything validated: serialize first, then write atomically per file.
        payloads = {name: _dump(doc) for name, doc in documents.items()}
        out_dir.mkdir(parents=True, exist_ok=True)
        for name, text in payloads.items():
            target = out_dir / f"{name}.json"
            with tempfile.NamedTemporaryFile(
                "w", encoding="utf-8", dir=out_dir, delete=False, suffix=".tmp"
            ) as tmp:
                tmp.write(text)
            Path(tmp.name).chmod(0o644)
            Path(tmp.name).replace(target)
            self.stdout.write(f"wrote {target}")
        self.stdout.write(
            self.style.SUCCESS(f"Exported {len(payloads)} files to {out_dir}")
        )
