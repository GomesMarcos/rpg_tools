import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { err, ok, type Result } from '@/types';

describe('Result', () => {
  // Feature: solo-rpg-offline-app, scaffold: ok/err discriminate on the `ok` flag.
  it('ok and err are discriminated by the ok flag', () => {
    fc.assert(
      fc.property(fc.integer(), fc.string(), (n, s) => {
        const good: Result<number, string> = ok(n);
        const bad: Result<number, string> = err(s);
        expect(good.ok).toBe(true);
        expect(bad.ok).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});

describe('LocalStore test environment', () => {
  it('provides IndexedDB through fake-indexeddb', () => {
    expect(indexedDB).toBeDefined();
  });
});
