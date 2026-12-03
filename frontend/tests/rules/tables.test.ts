import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDiceEngine, createSeededSource } from '@/rules/dice';
import {
  generateAdventureTitle,
  generateNpc,
  generateStoryHook,
  generateWeather,
  importTables,
  loadTableRegistry,
  lookup,
  parseTableFile,
  rollRandomWords,
  rollTable,
  suggestName,
  validateTable,
  validValues,
  type TableRegistry,
} from '@/rules/tables';

const DIR = resolve(__dirname, '../../public/data/tables');
const engine = (seed: number) => createDiceEngine({ source: createSeededSource(seed) });

let registry: TableRegistry;
beforeAll(async () => {
  const loaded = await loadTableRegistry(async (url) =>
    JSON.parse(readFileSync(resolve(DIR, url.split('/').pop()!), 'utf8')),
  );
  if (!loaded.ok) throw new Error(JSON.stringify(loaded.error));
  registry = loaded.value;
});

describe('bundled tables', () => {
  it('cover every valid value of their dice (Requirement 5.7)', () => {
    for (const [id, table] of registry.tables) {
      const checked = validateTable(table, id);
      expect(checked.ok, id).toBe(true);
    }
  });

  it('lookup finds an entry for every D66 value of every D66 table', () => {
    for (const [id, table] of registry.tables) {
      if (table.dice !== 'd66') continue;
      for (const v of validValues('d66')) expect(lookup(registry, id, v).ok, `${id} ${v}`).toBe(true);
    }
  });
});

describe('lookup / rollTable', () => {
  it('returns TABLE_NOT_FOUND for unknown tables', () => {
    expect(lookup(registry, 'nope/none', 11)).toEqual({
      ok: false,
      error: { code: 'TABLE_NOT_FOUND', id: 'nope/none' },
    });
    const rolled = rollTable(engine(1), registry, 'nope/none');
    expect(rolled.ok).toBe(false);
  });

  it('returns NO_ENTRY_FOR_VALUE for values outside the table', () => {
    const result = lookup(registry, 'events/events', 99);
    expect(result).toEqual({ ok: false, error: { code: 'NO_ENTRY_FOR_VALUE', table: 'events/events', value: 99 } });
  });

  it('rollTable reports the D66 and the matching entry (Requirement 5.2)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 31 }), (seed) => {
        const r = rollTable(engine(seed), registry, 'events/events');
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.value.value).toBe(r.value.roll.total);
        expect(r.value.entry.min).toBeLessThanOrEqual(r.value.value);
        expect(r.value.entry.max).toBeGreaterThanOrEqual(r.value.value);
      }),
    );
  });

  it('surfaces a data gap as NO_ENTRY_FOR_VALUE when rolling (Requirement 5.9)', () => {
    const gap = {
      formatVersion: 1,
      id: 'gap',
      meta: { source: 'test' },
      tables: { t: { dice: 'd6', entries: [{ min: 1, max: 5, text: 'x' }] } },
    };
    expect(parseTableFile(gap)).toEqual({ ok: false, error: { code: 'NO_ENTRY_FOR_VALUE', table: 'gap/t', value: 6 } });
  });
});

describe('validateTable / parseTableFile', () => {
  it('rejects overlaps, bad dice and bad versions as INVALID_TABLE_FILE', () => {
    const overlap = { dice: 'd6', entries: [{ min: 1, max: 4, text: 'a' }, { min: 4, max: 6, text: 'b' }] };
    expect(validateTable(overlap)).toMatchObject({ ok: false, error: { code: 'INVALID_TABLE_FILE' } });
    expect(validateTable({ dice: 'd20', entries: [] })).toMatchObject({ ok: false });
    expect(parseTableFile({ formatVersion: 2, id: 'x', meta: { source: 's' }, tables: {} })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TABLE_FILE' },
    });
    expect(parseTableFile('nope')).toMatchObject({ ok: false });
  });
});

describe('generators', () => {
  it('rollRandomWords returns 3 words by default and N on request (Requirements 5.3, 5.4)', () => {
    const def = rollRandomWords(engine(7), registry);
    expect(def.ok && def.value.length).toBe(3);
    const five = rollRandomWords(engine(7), registry, 5);
    expect(five.ok && five.value.length).toBe(5);
    if (five.ok) for (const w of five.value) expect(w.word).not.toBe('');
    expect(rollRandomWords(engine(7), registry, 0)).toMatchObject({ ok: false, error: { code: 'INVALID_COUNT' } });
  });

  it('generateNpc fills the six tables (Requirement 5.5)', () => {
    const npc = generateNpc(engine(3), registry);
    expect(npc.ok).toBe(true);
    if (npc.ok) expect(Object.keys(npc.value)).toEqual(['modifier', 'role', 'intent', 'desire', 'reaction', 'mood']);
  });

  it('generateStoryHook and generateWeather roll D66 tables (Requirements 5.1, 5.6)', () => {
    const hook = generateStoryHook(engine(4), registry);
    expect(hook.ok && hook.value.text).toContain(': ');
    const weather = generateWeather(engine(4), registry);
    expect(weather.ok && weather.value.entry.text).toBeTruthy();
  });

  it('is deterministic for the same seed', () => {
    const a = generateAdventureTitle(engine(11), registry, 'scifi');
    const b = generateAdventureTitle(engine(11), registry, 'scifi');
    expect(a).toEqual(b);
  });

  it('generateAdventureTitle respects theme and gender (Requirement 14.5)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 31 }), fc.constantFrom('fantasia', 'misterio', 'scifi'), (seed, theme) => {
        const title = generateAdventureTitle(engine(seed), registry, theme);
        expect(title.ok).toBe(true);
        if (!title.ok) return;
        expect(title.value).toMatch(/^(O|A) /);
        const pool = registry.names!.adventureThemes[theme]!;
        const words = [...pool.nouns_m, ...pool.nouns_f, ...pool.concepts];
        expect(words.some((w) => title.value.includes(w))).toBe(true);
        const fem = title.value.startsWith('A ');
        const adjectives = fem ? pool.adjectives_f : pool.adjectives_m;
        const other = fem ? pool.adjectives_m : pool.adjectives_f;
        const last = title.value.split(' ').pop()!;
        if (other.includes(last) && !adjectives.includes(last)) throw new Error(`gender mismatch: ${title.value}`);
      }),
    );
  });

  it('suggestName draws from the locale lists (Requirement 6.13)', () => {
    for (const locale of ['fr_FR', 'it_IT', 'en', 'pt_BR']) {
      const name = suggestName(engine(5), registry, locale);
      expect(name.ok).toBe(true);
      if (name.ok) {
        expect(registry.names!.locales[locale]!.firstNames).toContain(name.value.firstName);
        expect(registry.names!.locales[locale]!.lastNames).toContain(name.value.lastName);
      }
    }
    expect(suggestName(engine(5), registry, 'xx')).toMatchObject({ ok: false, error: { code: 'TABLE_NOT_FOUND' } });
  });
});

describe('importTables (Requirement 16.6)', () => {
  const custom = {
    formatVersion: 1,
    id: 'weather',
    meta: { source: 'Player', page: 1 },
    tables: { weather: { dice: 'd66', entries: [{ min: 11, max: 66, text: 'Sempre chuva' }] } },
  };

  it('replaces tables by file id and leaves the original registry untouched', () => {
    const imported = importTables(registry, JSON.stringify(custom));
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    const weather = generateWeather(engine(2), imported.value);
    expect(weather.ok && weather.value.entry.text).toBe('Sempre chuva');
    const original = generateWeather(engine(2), registry);
    expect(original.ok && original.value.entry.text).not.toBe('Sempre chuva');
    expect(imported.value.names).toBe(registry.names);
  });

  it('rejects invalid JSON and invalid files without changing anything', () => {
    expect(importTables(registry, '{bad')).toMatchObject({ ok: false, error: { code: 'INVALID_TABLE_FILE' } });
    expect(importTables(registry, { ...custom, formatVersion: 99 })).toMatchObject({ ok: false });
  });
});
