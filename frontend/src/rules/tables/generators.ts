import { err, ok } from '../../types';
import type { Result } from '../../types';
import type { DiceEngine } from '../dice';
import { rollTable } from './registry';
import type { GeneratorError, TableRegistry, TableRoll, ThemePool } from './types';

type GenResult<T> = Result<T, GeneratorError>;

/** Text shown for an entry (`text`, falling back to `title`). */
export const entryText = (roll: TableRoll): string => roll.entry.text ?? roll.entry.title ?? '';

/**
 * Uniform index in [0, size) built from d6 rolls (base-6 digits with rejection
 * sampling), so every random choice goes through the injected DiceEngine.
 */
export function randomIndex(engine: DiceEngine, size: number): GenResult<number> {
  if (!Number.isInteger(size) || size < 1) return err({ code: 'INVALID_COUNT', count: size });
  if (size === 1) return ok(0);
  let digits = 1;
  while (6 ** digits < size) digits++;
  const space = 6 ** digits;
  const limit = space - (space % size);
  for (;;) {
    const roll = engine.nd6(digits);
    if (!roll.ok) return roll;
    const value = roll.value.dice.reduce<number>((acc, d) => acc * 6 + (d - 1), 0);
    if (value < limit) return ok(value % size);
  }
}

function pick<T>(engine: DiceEngine, items: readonly T[]): GenResult<T> {
  const index = randomIndex(engine, items.length);
  if (!index.ok) return index;
  return ok(items[index.value] as T);
}

export interface RandomWord {
  /** Column chosen by the d6 roll: "1-2", "3-4" or "5-6". */
  column: string;
  columnRoll: TableRoll;
  wordRoll: TableRoll;
  word: string;
}

/** Rolls 1d6 for the column and a D66 for the word (Requirement 5.3). */
export function rollRandomWord(engine: DiceEngine, registry: TableRegistry): GenResult<RandomWord> {
  const columnRoll = rollTable(engine, registry, 'random_words/columnSelector');
  if (!columnRoll.ok) return columnRoll;
  const column = columnRoll.value.entry.text ?? '';
  const wordRoll = rollTable(engine, registry, `random_words/columns/${column}`);
  if (!wordRoll.ok) return wordRoll;
  return ok({ column, columnRoll: columnRoll.value, wordRoll: wordRoll.value, word: entryText(wordRoll.value) });
}

/** Rolls several random words; `count` defaults to 3 (Requirement 5.4). */
export function rollRandomWords(
  engine: DiceEngine,
  registry: TableRegistry,
  count = 3,
): GenResult<RandomWord[]> {
  if (!Number.isInteger(count) || count < 1) return err({ code: 'INVALID_COUNT', count });
  const words: RandomWord[] = [];
  for (let i = 0; i < count; i++) {
    const word = rollRandomWord(engine, registry);
    if (!word.ok) return word;
    words.push(word.value);
  }
  return ok(words);
}

export const NPC_TABLES = ['modifier', 'role', 'intent', 'desire', 'reaction', 'mood'] as const;
export type NpcField = (typeof NPC_TABLES)[number];
export type Npc = Record<NpcField, TableRoll>;

/** One D66 on each of the six NPC tables (Requirement 5.5). */
export function generateNpc(engine: DiceEngine, registry: TableRegistry): GenResult<Npc> {
  const npc: Partial<Npc> = {};
  for (const field of NPC_TABLES) {
    const rolled = rollTable(engine, registry, `npc/${field}`);
    if (!rolled.ok) return rolled;
    npc[field] = rolled.value;
  }
  return ok(npc as Npc);
}

export interface StoryHook {
  subject: TableRoll;
  occurrence: TableRoll;
  /** "Assunto: Acontecimento" combination. */
  text: string;
}

/** One D66 in Assunto and one in Acontecimento (Requirement 5.6). */
export function generateStoryHook(engine: DiceEngine, registry: TableRegistry): GenResult<StoryHook> {
  const subject = rollTable(engine, registry, 'story_hooks/subject');
  if (!subject.ok) return subject;
  const occurrence = rollTable(engine, registry, 'story_hooks/occurrence');
  if (!occurrence.ok) return occurrence;
  return ok({
    subject: subject.value,
    occurrence: occurrence.value,
    text: `${entryText(subject.value)}: ${entryText(occurrence.value)}`,
  });
}

export function generateWeather(engine: DiceEngine, registry: TableRegistry): GenResult<TableRoll> {
  return rollTable(engine, registry, 'weather/weather');
}

export type AdventureTheme = 'fantasia' | 'misterio' | 'scifi';
const TITLE_PATTERNS = ['of_concept', 'of_place', 'adj_noun', 'quest_for'] as const;

/**
 * Adventure title that respects grammatical gender, ported from
 * `backend/adventure_names.py` (Requirement 14.5). Unknown themes fall back to "fantasia".
 */
export function generateAdventureTitle(
  engine: DiceEngine,
  registry: TableRegistry,
  theme: AdventureTheme | string = 'fantasia',
): GenResult<string> {
  const themes = registry.names?.adventureThemes;
  const pool: ThemePool | undefined = themes?.[theme] ?? themes?.fantasia;
  if (!pool) return err({ code: 'TABLE_NOT_FOUND', id: `names/adventureThemes/${theme}` });

  const feminine = randomIndex(engine, 2);
  if (!feminine.ok) return feminine;
  const fem = feminine.value === 1;
  const article = fem ? 'A' : 'O';
  const noun = pick(engine, fem ? pool.nouns_f : pool.nouns_m);
  if (!noun.ok) return noun;
  const adjective = pick(engine, fem ? pool.adjectives_f : pool.adjectives_m);
  if (!adjective.ok) return adjective;
  const pattern = pick(engine, TITLE_PATTERNS);
  if (!pattern.ok) return pattern;

  switch (pattern.value) {
    case 'of_concept': {
      const concept = pick(engine, pool.concepts);
      return concept.ok ? ok(`${article} ${noun.value} de ${concept.value}`) : concept;
    }
    case 'of_place': {
      const placeFem = randomIndex(engine, 2);
      if (!placeFem.ok) return placeFem;
      const place = pick(engine, placeFem.value === 1 ? pool.places_f : pool.places_m);
      if (!place.ok) return place;
      const preposition = placeFem.value === 1 ? 'da' : 'do';
      return ok(`${article} ${noun.value} ${preposition} ${place.value}`);
    }
    case 'adj_noun':
      return ok(`${article} ${noun.value} ${adjective.value}`);
    case 'quest_for': {
      const concept = pick(engine, pool.concepts);
      return concept.ok ? ok(`O Chamado de ${concept.value}`) : concept;
    }
  }
}

export interface SuggestedName {
  locale: string;
  firstName: string;
  lastName: string;
  fullName: string;
}

/** Suggests a name from the embedded lists of a locale: fr_FR, it_IT, en or pt_BR (Requirement 6.13). */
export function suggestName(
  engine: DiceEngine,
  registry: TableRegistry,
  locale = 'pt_BR',
): GenResult<SuggestedName> {
  const names = registry.names?.locales[locale];
  if (!names) return err({ code: 'TABLE_NOT_FOUND', id: `names/locales/${locale}` });
  const first = pick(engine, names.firstNames);
  if (!first.ok) return first;
  const last = pick(engine, names.lastNames);
  if (!last.ok) return last;
  return ok({
    locale,
    firstName: first.value,
    lastName: last.value,
    fullName: `${first.value} ${last.value}`,
  });
}
