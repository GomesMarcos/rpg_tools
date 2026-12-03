import type { AttributeModifier, Result } from '../../types';
import { err, ok } from '../../types';
import type { DiceEngine, DiceError } from '../dice';
import { ABILITY_NAMES, CHARACTER_CLASS_NAMES, WEAPONS } from './data';
import type { WeaponData } from './data';

/** Starting saving throw (Requirement 6.3). */
export const INITIAL_SAVING_THROW = 9;

/** Converts a 2d6 attribute roll total into a modifier (Requirement 6.2). */
export function attributeModifierFromRoll(total: number): AttributeModifier {
  if (total <= 2) return -2;
  if (total <= 4) return -1;
  if (total <= 9) return 0;
  if (total <= 11) return 1;
  return 2;
}

/** Converts a 2d6 protection roll total into an armor class (Requirement 6.6). */
export function armorClassFromRoll(total: number): number {
  if (total <= 4) return 6;
  if (total <= 9) return 7;
  if (total <= 11) return 8;
  return 9;
}

/** Starting HP: max(1, d6 + physical modifier) (Requirement 6.4). */
export function rollStartingHp(
  engine: DiceEngine,
  physical: AttributeModifier,
): Result<number, DiceError> {
  const roll = engine.d6();
  if (!roll.ok) return roll;
  return ok(Math.max(1, roll.value.total + physical));
}

/** Rolls 1d6 on the weapon table (Requirement 6.5). */
export function rollWeapon(engine: DiceEngine): Result<WeaponData, DiceError> {
  const roll = engine.d6();
  if (!roll.ok) return roll;
  const weapon = WEAPONS.find((w) => w.roll === roll.value.total);
  // The table covers every d6 face, so this is unreachable with a valid engine.
  return weapon ? ok(weapon) : err({ code: 'OUT_OF_RANGE', value: roll.value.total, min: 1, max: 6 });
}

export interface CharacterDraft {
  name: string;
  armorClass: number;
  savingThrow: number;
  characterClass: string;
  hp: number;
  weapon: string;
  physical: AttributeModifier;
  mental: AttributeModifier;
  ability: string;
  spells?: string[];
}

export type CharacterField = keyof CharacterDraft;

/** Field-level error messages (pt-BR), keyed by field name. */
export type CharacterErrors = Partial<Record<CharacterField, string>>;

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** Validates the simple character sheet (Requirements 6.2-6.8, 6.12). */
export function validateCharacter(input: Partial<Record<CharacterField, unknown>>): Result<CharacterDraft, CharacterErrors> {
  const errors: CharacterErrors = {};

  if (!isText(input.name)) errors.name = 'Informe o nome do personagem.';
  if (!isInt(input.armorClass) || input.armorClass < 0) errors.armorClass = 'Classe de Armadura inválida.';
  if (!isInt(input.savingThrow) || input.savingThrow < 0) errors.savingThrow = 'Salvaguarda inválida.';
  if (!isText(input.characterClass) || !CHARACTER_CLASS_NAMES.includes(input.characterClass)) {
    errors.characterClass = 'Escolha uma Classe válida.';
  }
  if (!isInt(input.hp)) errors.hp = 'Pontos de Vida inválidos.';
  if (!isText(input.weapon)) errors.weapon = 'Informe a Arma.';
  for (const f of ['physical', 'mental'] as const) {
    const v = input[f];
    if (!isInt(v) || v < -2 || v > 2) errors[f] = 'O atributo deve estar entre -2 e +2.';
  }
  if (!isText(input.ability) || !ABILITY_NAMES.includes(input.ability)) {
    errors.ability = 'Escolha uma Habilidade válida.';
  }
  if (
    input.spells !== undefined &&
    (!Array.isArray(input.spells) || !input.spells.every((s) => typeof s === 'string'))
  ) {
    errors.spells = 'Lista de magias inválida.';
  }

  if (Object.keys(errors).length > 0) return err(errors);
  return ok({
    name: (input.name as string).trim(),
    armorClass: input.armorClass as number,
    savingThrow: input.savingThrow as number,
    characterClass: input.characterClass as string,
    hp: input.hp as number,
    weapon: (input.weapon as string).trim(),
    physical: input.physical as AttributeModifier,
    mental: input.mental as AttributeModifier,
    ability: input.ability as string,
    ...(input.spells !== undefined ? { spells: input.spells as string[] } : {}),
  });
}
