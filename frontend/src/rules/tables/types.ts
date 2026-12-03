import type { Result } from '../../types';
import type { DiceError, Roll } from '../dice';

/** Dice notations supported by table files. */
export type TableDice = 'd6' | '2d6' | '3d6' | 'd66';

/** One row of a table: covers every value from `min` to `max` (inclusive). */
export interface TableEntry {
  min: number;
  max: number;
  text?: string;
  title?: string;
  [extra: string]: unknown;
}

/** A random table (`RandomTable`). */
export interface RandomTable {
  dice: TableDice;
  entries: TableEntry[];
  title?: string;
  page?: number | string;
}

export interface TableFileMeta {
  /** Origin of the content (Classic Roll or VrzzN), Requirement 16.2. */
  source: string;
  page?: number | string | null;
  title?: string;
  author?: string;
}

/**
 * Versioned table file (Requirement 16.1, documented import format):
 *
 * ```json
 * {
 *   "formatVersion": 1,
 *   "id": "my_tables",
 *   "meta": { "source": "VrzzN", "page": 2, "title": "..." },
 *   "tables": {
 *     "events": { "dice": "d66", "entries": [{ "min": 11, "max": 12, "text": "..." }] },
 *     "columns": { "1-2": { "dice": "d66", "entries": [] } }
 *   }
 * }
 * ```
 *
 * A `tables` value is either a table (has `entries`), a group of tables (an
 * object whose values are all tables, e.g. random-word columns) or a constant
 * (any other value, ignored by the registry).
 */
export interface TableFile {
  formatVersion: number;
  id: string;
  meta: TableFileMeta;
  tables: Record<string, unknown>;
}

export const SUPPORTED_TABLE_FORMAT_VERSION = 1;

/** Adventure title word pools for one theme (mirrors `backend/adventure_names.py`). */
export interface ThemePool {
  nouns_m: string[];
  nouns_f: string[];
  adjectives_m: string[];
  adjectives_f: string[];
  places_m: string[];
  places_f: string[];
  concepts: string[];
}

export interface LocaleNames {
  firstNames: string[];
  lastNames: string[];
}

/** Content of `names.json`. */
export interface NamesData {
  locales: Record<string, LocaleNames>;
  adventureThemes: Record<string, ThemePool>;
}

export type TableError =
  | { code: 'TABLE_NOT_FOUND'; id: string }
  | { code: 'NO_ENTRY_FOR_VALUE'; table: string; value: number }
  | { code: 'INVALID_TABLE_FILE'; reason: string; fileId?: string };

export type GeneratorError = TableError | DiceError | { code: 'INVALID_COUNT'; count: number };

/** Immutable set of loaded tables. Keys look like `npc/modifier` or `random_words/columns/1-2`. */
export interface TableRegistry {
  readonly tables: ReadonlyMap<string, RandomTable>;
  readonly files: ReadonlyMap<string, TableFileMeta>;
  readonly names?: NamesData;
}

export interface TableRoll {
  table: string;
  /** The raw dice that were rolled. */
  roll: Roll;
  /** Value looked up (d66: 11..66). */
  value: number;
  entry: TableEntry;
}

export type TableResult<T> = Result<T, TableError>;
