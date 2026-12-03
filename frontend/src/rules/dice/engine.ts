import { err, ok } from '../../types';
import type { Die, Result } from '../../types';
import { createSeededSource } from './sources';
import type { DiceEngine, DiceEngineOptions, DiceError, Roll, RollMode } from './types';

/**
 * Creates a DiceEngine. Rolls are atomic: if the source fails mid-roll
 * (e.g. manual input out of range) no Roll is produced.
 *
 * `easier` / `harder` roll 3d6 and keep two dice, following Requirement 3.3
 * literally: harder discards the lowest die, easier discards the highest.
 */
export function createDiceEngine(options: DiceEngineOptions): DiceEngine {
  let source = options.source;
  const now = options.now ?? (() => new Date());

  const rollDice = (count: number): Result<Die[], DiceError> => {
    const dice: Die[] = [];
    for (let i = 0; i < count; i++) {
      const die = source.next();
      if (!die.ok) return die;
      dice.push(die.value);
    }
    return ok(dice);
  };

  const build = (dice: Die[], keptDice: Die[], modifier: number): Roll => ({
    dice,
    keptDice,
    modifier,
    total: keptDice.reduce<number>((sum, d) => sum + d, 0) + modifier,
    timestamp: now().toISOString(),
  });

  const plain = (count: number, modifier: number): Result<Roll, DiceError> => {
    const dice = rollDice(count);
    if (!dice.ok) return dice;
    return ok(build(dice.value, [...dice.value], modifier));
  };

  const withMode = (mode: RollMode, modifier: number): Result<Roll, DiceError> => {
    const rolled = rollDice(3);
    if (!rolled.ok) return rolled;
    const dice = rolled.value;
    const sorted = [...dice].sort((a, b) => a - b);
    const kept = mode === 'harder' ? sorted.slice(1) : sorted.slice(0, 2);
    return ok(build(dice, kept, modifier));
  };

  return {
    d6: (modifier = 0) => plain(1, modifier),
    twoD6: (modifier = 0, mode) => (mode ? withMode(mode, modifier) : plain(2, modifier)),
    threeD6: (modifier = 0) => plain(3, modifier),
    d66() {
      const rolled = rollDice(2);
      if (!rolled.ok) return rolled;
      const [tens, units] = rolled.value as [Die, Die];
      return ok({
        dice: [tens, units],
        keptDice: [tens, units],
        modifier: 0,
        total: tens * 10 + units,
        timestamp: now().toISOString(),
      });
    },
    nd6(count, modifier = 0) {
      if (!Number.isInteger(count) || count < 1) {
        return err({ code: 'INVALID_COUNT', count });
      }
      return plain(count, modifier);
    },
    reseed(seed) {
      source = createSeededSource(seed);
    },
  };
}
