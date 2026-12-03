import { err, ok } from '../../types';
import type { Result } from '../../types';
import type { DiceEngine, DiceError, Roll } from '../dice';
import {
  SUPPORTED_TABLE_FORMAT_VERSION,
  type NamesData,
  type RandomTable,
  type TableDice,
  type TableEntry,
  type TableError,
  type TableFile,
  type TableFileMeta,
  type TableRegistry,
  type TableRoll,
} from './types';

const DICE: readonly TableDice[] = ['d6', '2d6', '3d6', 'd66'];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const invalid = (reason: string, fileId?: string): TableError => ({
  code: 'INVALID_TABLE_FILE',
  reason,
  ...(fileId === undefined ? {} : { fileId }),
});

/** Every value the dice can produce. */
export function validValues(dice: TableDice): number[] {
  switch (dice) {
    case 'd6':
      return [1, 2, 3, 4, 5, 6];
    case '2d6':
      return Array.from({ length: 11 }, (_, i) => i + 2);
    case '3d6':
      return Array.from({ length: 16 }, (_, i) => i + 3);
    case 'd66': {
      const values: number[] = [];
      for (let t = 1; t <= 6; t++) for (let u = 1; u <= 6; u++) values.push(t * 10 + u);
      return values;
    }
  }
}

/**
 * Checks shape and full coverage of a table (Requirement 5.7): every value the
 * dice can produce has exactly one entry. Malformed data and overlaps return
 * `INVALID_TABLE_FILE`; a gap returns `NO_ENTRY_FOR_VALUE` for the first missing value.
 */
export function validateTable(input: unknown, name = 'table'): Result<RandomTable, TableError> {
  if (!isRecord(input)) return err(invalid(`${name}: not an object`));
  const dice = input.dice;
  if (typeof dice !== 'string' || !DICE.includes(dice as TableDice)) {
    return err(invalid(`${name}: unsupported dice ${JSON.stringify(dice)}`));
  }
  const entries = input.entries;
  if (!Array.isArray(entries)) return err(invalid(`${name}: entries must be an array`));

  const valid = new Set(validValues(dice as TableDice));
  const covered = new Set<number>();
  for (const [i, entry] of entries.entries()) {
    if (
      !isRecord(entry) ||
      !Number.isInteger(entry.min) ||
      !Number.isInteger(entry.max) ||
      (entry.min as number) > (entry.max as number)
    ) {
      return err(invalid(`${name}: entry ${i} needs integer min <= max`));
    }
    for (const field of ['text', 'title'] as const) {
      if (entry[field] !== undefined && typeof entry[field] !== 'string') {
        return err(invalid(`${name}: entry ${i} ${field} must be a string`));
      }
    }
    for (let v = entry.min as number; v <= (entry.max as number); v++) {
      if (!valid.has(v)) continue;
      if (covered.has(v)) return err(invalid(`${name}: value ${v} is covered twice`));
      covered.add(v);
    }
  }
  for (const v of validValues(dice as TableDice)) {
    if (!covered.has(v)) return err({ code: 'NO_ENTRY_FOR_VALUE', table: name, value: v });
  }
  return ok(input as unknown as RandomTable);
}

const isTableLike = (v: unknown): boolean => isRecord(v) && 'entries' in v;

/** Versioned JSON loader for one table file: checks version, metadata and every table. */
export function parseTableFile(json: unknown): Result<TableFile, TableError> {
  if (!isRecord(json)) return err(invalid('file is not a JSON object'));
  const fileId = typeof json.id === 'string' ? json.id : undefined;
  if (json.formatVersion !== SUPPORTED_TABLE_FORMAT_VERSION) {
    return err(invalid(`unsupported formatVersion ${JSON.stringify(json.formatVersion)}`, fileId));
  }
  if (fileId === undefined || fileId === '' || fileId.includes('/')) {
    return err(invalid('id must be a non-empty string without "/"'));
  }
  if (!isRecord(json.meta) || typeof json.meta.source !== 'string' || json.meta.source === '') {
    return err(invalid('meta.source is required', fileId));
  }
  if (!isRecord(json.tables)) return err(invalid('tables must be an object', fileId));
  for (const [key, value] of Object.entries(json.tables)) {
    for (const [path, table] of flatten(key, value)) {
      const checked = validateTable(table, `${fileId}/${path}`);
      if (!checked.ok) return err(withFile(checked.error, fileId));
    }
  }
  return ok(json as unknown as TableFile);
}

function withFile(error: TableError, fileId: string): TableError {
  return error.code === 'INVALID_TABLE_FILE' ? { ...error, fileId } : error;
}

/** Yields `[path, table]` pairs for a table, a group of tables, or nothing for constants. */
function flatten(key: string, value: unknown): Array<[string, unknown]> {
  if (isTableLike(value)) return [[key, value]];
  if (isRecord(value)) {
    const children = Object.entries(value);
    if (children.length > 0 && children.every(([, c]) => isTableLike(c))) {
      return children.map(([sub, c]) => [`${key}/${sub}`, c]);
    }
  }
  return [];
}

export function createTableRegistry(files: TableFile[], names?: NamesData): TableRegistry {
  const tables = new Map<string, RandomTable>();
  const metas = new Map<string, TableFileMeta>();
  for (const file of files) {
    metas.set(file.id, file.meta);
    for (const [key, value] of Object.entries(file.tables)) {
      for (const [path, table] of flatten(key, value)) {
        tables.set(`${file.id}/${path}`, table as RandomTable);
      }
    }
  }
  return names ? { tables, files: metas, names } : { tables, files: metas };
}

/** Looks up the entry covering `value` (Requirements 5.2, 5.9). */
export function lookup(
  registry: TableRegistry,
  tableId: string,
  value: number,
): Result<TableEntry, TableError> {
  const table = registry.tables.get(tableId);
  if (!table) return err({ code: 'TABLE_NOT_FOUND', id: tableId });
  const entry = table.entries.find((e) => e.min <= value && value <= e.max);
  return entry ? ok(entry) : err({ code: 'NO_ENTRY_FOR_VALUE', table: tableId, value });
}

function rollDice(engine: DiceEngine, dice: TableDice): Result<Roll, DiceError> {
  switch (dice) {
    case 'd6':
      return engine.d6();
    case '2d6':
      return engine.twoD6();
    case '3d6':
      return engine.threeD6();
    case 'd66':
      return engine.d66();
  }
}

/** Rolls the table's own dice and returns the matching entry (Requirement 5.2). */
export function rollTable(
  engine: DiceEngine,
  registry: TableRegistry,
  tableId: string,
): Result<TableRoll, TableError | DiceError> {
  const table = registry.tables.get(tableId);
  if (!table) return err({ code: 'TABLE_NOT_FOUND', id: tableId });
  const roll = rollDice(engine, table.dice);
  if (!roll.ok) return roll;
  const entry = lookup(registry, tableId, roll.value.total);
  if (!entry.ok) return entry;
  return ok({ table: tableId, roll: roll.value, value: roll.value.total, entry: entry.value });
}

export function validateNamesData(json: unknown): Result<NamesData, TableError> {
  const fail = (reason: string) => err(invalid(reason, 'names'));
  if (!isRecord(json) || json.formatVersion !== SUPPORTED_TABLE_FORMAT_VERSION) {
    return fail('names file has an unsupported formatVersion');
  }
  const { locales, adventureThemes } = json;
  if (!isRecord(locales) || !isRecord(adventureThemes)) return fail('locales/adventureThemes missing');
  const isStrings = (v: unknown) =>
    Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === 'string');
  for (const [name, l] of Object.entries(locales)) {
    if (!isRecord(l) || !isStrings(l.firstNames) || !isStrings(l.lastNames)) {
      return fail(`locale ${name} needs non-empty firstNames and lastNames`);
    }
  }
  const poolKeys = ['nouns_m', 'nouns_f', 'adjectives_m', 'adjectives_f', 'places_m', 'places_f', 'concepts'];
  for (const [name, pool] of Object.entries(adventureThemes)) {
    if (!isRecord(pool) || !poolKeys.every((k) => isStrings(pool[k]))) {
      return fail(`theme ${name} has incomplete word pools`);
    }
  }
  return ok({ locales, adventureThemes } as unknown as NamesData);
}

export const TABLE_FILE_IDS = [
  'classic_roll',
  'events',
  'npc',
  'random_words',
  'story_hooks',
  'weather',
] as const;

/**
 * Loads every bundled table file (plus `names`) with an injected JSON fetcher,
 * so the rules layer stays free of DOM and network globals.
 */
export async function loadTableRegistry(
  fetchJson: (url: string) => Promise<unknown>,
  baseUrl = '/data/tables/',
): Promise<Result<TableRegistry, TableError>> {
  const files: TableFile[] = [];
  for (const id of TABLE_FILE_IDS) {
    let json: unknown;
    try {
      json = await fetchJson(`${baseUrl}${id}.json`);
    } catch {
      return err(invalid('file could not be read or parsed', id));
    }
    const parsed = parseTableFile(json);
    if (!parsed.ok) return parsed;
    files.push(parsed.value);
  }
  let namesJson: unknown;
  try {
    namesJson = await fetchJson(`${baseUrl}names.json`);
  } catch {
    return err(invalid('file could not be read or parsed', 'names'));
  }
  const names = validateNamesData(namesJson);
  if (!names.ok) return names;
  return ok(createTableRegistry(files, names.value));
}

/**
 * Imports a player-provided table file (Requirement 16.6), as a JSON string or
 * parsed value. Returns a new registry; imported tables replace bundled ones
 * with the same file id. The original registry is never modified.
 */
export function importTables(
  registry: TableRegistry,
  input: unknown,
): Result<TableRegistry, TableError> {
  let json = input;
  if (typeof input === 'string') {
    try {
      json = JSON.parse(input);
    } catch {
      return err(invalid('not valid JSON'));
    }
  }
  const parsed = parseTableFile(json);
  if (!parsed.ok) return parsed;
  const file = parsed.value;
  const prefix = `${file.id}/`;
  const tables = new Map([...registry.tables].filter(([key]) => !key.startsWith(prefix)));
  const files = new Map(registry.files);
  const replaced = createTableRegistry([file]);
  for (const [key, table] of replaced.tables) tables.set(key, table);
  files.set(file.id, file.meta);
  return ok(registry.names ? { tables, files, names: registry.names } : { tables, files });
}
