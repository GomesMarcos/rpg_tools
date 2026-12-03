/** Explicit success/failure value. Domain rules never throw; they return a Result. */
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

/** A single six-sided die face. */
export type Die = 1 | 2 | 3 | 4 | 5 | 6;

/** 32-bit unsigned integer used to seed the mulberry32 PRNG. */
export type Seed = number;

/** Attribute modifier derived from a 2d6 roll (Requirement 6.2): -2 to +2. */
export type AttributeModifier = -2 | -1 | 0 | 1 | 2;

/** ISO 8601 timestamp string. */
export type IsoTimestamp = string;
