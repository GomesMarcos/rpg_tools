import { err, ok } from '../../types';
import type { Die, Seed } from '../../types';
import type { DieSource } from './types';

type RandomFiller = (buffer: Uint8Array<ArrayBuffer>) => unknown;

/** Largest multiple of 6 that fits in a byte; bytes >= this are rejected to avoid modulo bias. */
const REJECTION_LIMIT = 252;

/**
 * Secure source based on `crypto.getRandomValues` with rejection sampling.
 * `fill` is injectable for tests; it defaults to the global Web Crypto.
 */
export function createSecureSource(fill?: RandomFiller): DieSource {
  const fillBytes: RandomFiller = fill ?? ((b) => globalThis.crypto.getRandomValues(b));
  const buffer = new Uint8Array(new ArrayBuffer(32));
  let index = buffer.length;
  return {
    next() {
      for (;;) {
        if (index >= buffer.length) {
          fillBytes(buffer);
          index = 0;
        }
        const byte = buffer[index++]!;
        if (byte < REJECTION_LIMIT) return ok(((byte % 6) + 1) as Die);
      }
    },
  };
}

/** mulberry32 PRNG: float in [0, 1). */
export function mulberry32(seed: Seed): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic source: the same seed yields the same die sequence. */
export function createSeededSource(seed: Seed): DieSource {
  const random = mulberry32(seed);
  return { next: () => ok((Math.floor(random() * 6) + 1) as Die) };
}

/**
 * Source for physical dice typed by the player. Serves `values` in order and
 * returns `OUT_OF_RANGE` for anything that is not an integer from 1 to 6.
 * Values can be appended later with `push`.
 */
export function createManualSource(values: readonly number[] = []): DieSource & {
  push(...more: number[]): void;
} {
  const queue = [...values];
  return {
    push(...more) {
      queue.push(...more);
    },
    next() {
      if (queue.length === 0) return err({ code: 'EXHAUSTED' });
      const value = queue.shift()!;
      if (!Number.isInteger(value) || value < 1 || value > 6) {
        return err({ code: 'OUT_OF_RANGE', value, min: 1, max: 6 });
      }
      return ok(value as Die);
    },
  };
}
