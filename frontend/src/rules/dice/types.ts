import type { Die, IsoTimestamp, Result, Seed } from '../../types';

export type DiceError =
  /** A manual die value outside 1..6 (or not an integer). */
  | { code: 'OUT_OF_RANGE'; value: number; min: 1; max: 6 }
  /** The manual source has no more values to provide. */
  | { code: 'EXHAUSTED' }
  /** `nd6` was called with a count that is not a positive integer. */
  | { code: 'INVALID_COUNT'; count: number };

/** Produces one die face per call. */
export interface DieSource {
  next(): Result<Die, DiceError>;
}

export type RollMode = 'easier' | 'harder';

export interface Roll {
  /** Every die physically rolled, in order. */
  dice: Die[];
  /** Dice that count toward the total (differs from `dice` for easier/harder). */
  keptDice: Die[];
  modifier: number;
  total: number;
  timestamp: IsoTimestamp;
}

export interface DiceEngine {
  d6(modifier?: number): Result<Roll, DiceError>;
  /** 2d6; with `mode` rolls 3d6 and keeps two dice (see `createDiceEngine`). */
  twoD6(modifier?: number, mode?: RollMode): Result<Roll, DiceError>;
  threeD6(modifier?: number): Result<Roll, DiceError>;
  /** First die is the tens digit, second the units digit (11..66). */
  d66(): Result<Roll, DiceError>;
  nd6(count: number, modifier?: number): Result<Roll, DiceError>;
  /** Replace the die source with a deterministic one built from `seed`. */
  reseed(seed: Seed): void;
}

export interface DiceEngineOptions {
  source: DieSource;
  /** Injectable clock for tests; defaults to the current time. */
  now?: () => Date;
}
