import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createDiceEngine,
  createSecureSource,
  createSeededSource,
  type DiceEngine,
  type DieSource,
  type Roll,
} from '@/rules/dice';
import type { Result } from '@/types';

const isDie = (d: number) => Number.isInteger(d) && d >= 1 && d <= 6;

type Kind = 'd6' | 'twoD6' | 'threeD6' | 'd66' | 'nd6' | 'easier' | 'harder';

/** Rolls the given kind on the engine; `count` is only used by nd6. */
function roll(engine: DiceEngine, kind: Kind, count: number): Result<Roll, unknown> {
  switch (kind) {
    case 'd6':
      return engine.d6();
    case 'twoD6':
      return engine.twoD6();
    case 'threeD6':
      return engine.threeD6();
    case 'd66':
      return engine.d66();
    case 'nd6':
      return engine.nd6(count);
    case 'easier':
      return engine.twoD6(0, 'easier');
    case 'harder':
      return engine.twoD6(0, 'harder');
  }
}

const kindArb = fc.constantFrom<Kind>('d6', 'twoD6', 'threeD6', 'd66', 'nd6', 'easier', 'harder');
const seedArb = fc.integer({ min: 0, max: 0xffffffff });

const sources: Array<[string, (seed: number) => DieSource]> = [
  ['seeded', (seed) => createSeededSource(seed)],
  ['secure', () => createSecureSource()],
];

describe('DiceEngine die range', () => {
  describe.each(sources)('%s source', (_name, makeSource) => {
    // Feature: solo-rpg-offline-app, Property 1: Individual dice are always uniform in [1, 6]
    // **Validates: Requirements 3.1**
    it('every die of every roll type is an integer in [1, 6]', () => {
      fc.assert(
        fc.property(
          seedArb,
          fc.array(fc.tuple(kindArb, fc.integer({ min: 1, max: 20 })), { minLength: 1, maxLength: 30 }),
          (seed, rolls) => {
            const engine = createDiceEngine({ source: makeSource(seed) });
            for (const [kind, count] of rolls) {
              const result = roll(engine, kind, count);
              expect(result.ok).toBe(true);
              if (!result.ok) return;
              const { dice, keptDice } = result.value;
              expect(dice.length).toBeGreaterThan(0);
              expect(dice.every(isDie)).toBe(true);
              expect(keptDice.every(isDie)).toBe(true);
            }
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  // Feature: solo-rpg-offline-app, Property 1: dice stay in range after reseed()
  // **Validates: Requirements 3.1**
  it('dice stay in [1, 6] after reseeding the engine', () => {
    fc.assert(
      fc.property(seedArb, seedArb, (first, second) => {
        const engine = createDiceEngine({ source: createSeededSource(first) });
        engine.reseed(second);
        const result = engine.nd6(20);
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.value.dice.every(isDie)).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: solo-rpg-offline-app, Property 1: uniformity sanity check
  // **Validates: Requirements 3.1**
  it.each(sources)('%s source produces all six faces with roughly uniform frequency', (_n, make) => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const engine = createDiceEngine({ source: make(seed) });
        const total = 6000;
        const result = engine.nd6(total);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const counts = new Array<number>(7).fill(0);
        for (const d of result.value.dice) counts[d]!++;
        for (let face = 1; face <= 6; face++) {
          // Expected 1000 per face; allow a very wide band (~±20%) to avoid flakiness.
          expect(counts[face]!).toBeGreaterThan(800);
          expect(counts[face]!).toBeLessThan(1200);
        }
      }),
      { numRuns: 100 },
    );
  });
});
