import type { AttributeModifier, Result } from '../../types';
import { ok } from '../../types';
import type { DiceEngine, DiceError, Roll } from '../dice';

/** Fixed difficulty values (Requirements 8.2, 8.3). */
export const FIXED_DIFFICULTIES = {
  normal: 7,
  hard: 10,
  extreme: 12,
} as const;

export type FixedDifficultyName = keyof typeof FIXED_DIFFICULTIES;

/** Either a named fixed difficulty or a difficulty rolled on 2d6. */
export type DifficultySpec = { kind: 'fixed'; level: FixedDifficultyName } | { kind: 'random' };

export interface CheckInput {
  /** Attribute modifier chosen for the check (physical or mental). */
  attributeModifier: AttributeModifier;
  /** Sum of any additional modifiers; defaults to 0. */
  extraModifier?: number;
  difficulty: DifficultySpec;
}

export interface CheckResult {
  /** The 2d6 roll; `roll.total` already includes attribute and extra modifiers. */
  roll: Roll;
  difficulty: number;
  /** Roll used to determine a random difficulty; absent for fixed difficulty. */
  difficultyRoll?: Roll;
  success: boolean;
}

export interface SavingThrowResult {
  roll: Roll;
  savingThrow: number;
  success: boolean;
}

/**
 * Resolves a Check (Requirements 8.1-8.4): rolls 2d6, adds the attribute modifier and
 * extra modifiers, and succeeds when the total is >= the difficulty.
 */
export function resolveCheck(engine: DiceEngine, input: CheckInput): Result<CheckResult, DiceError> {
  const modifier = input.attributeModifier + (input.extraModifier ?? 0);

  let difficulty: number;
  let difficultyRoll: Roll | undefined;
  if (input.difficulty.kind === 'fixed') {
    difficulty = FIXED_DIFFICULTIES[input.difficulty.level];
  } else {
    const rolled = engine.twoD6();
    if (!rolled.ok) return rolled;
    difficultyRoll = rolled.value;
    difficulty = rolled.value.total;
  }

  const roll = engine.twoD6(modifier);
  if (!roll.ok) return roll;

  const result: CheckResult = {
    roll: roll.value,
    difficulty,
    success: roll.value.total >= difficulty,
  };
  if (difficultyRoll) result.difficultyRoll = difficultyRoll;
  return ok(result);
}

/** Resolves a saving throw (Requirement 8.5): 2d6 succeeds when total >= savingThrow. */
export function resolveSavingThrow(
  engine: DiceEngine,
  savingThrow: number,
): Result<SavingThrowResult, DiceError> {
  const roll = engine.twoD6();
  if (!roll.ok) return roll;
  return ok({ roll: roll.value, savingThrow, success: roll.value.total >= savingThrow });
}
