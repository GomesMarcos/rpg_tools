import { beforeEach, describe, expect, it } from 'vitest';
import { LocalStore } from '@/data';
import { exportCampaign, importBackup, parseBackup, serializeBackup } from '@/services/backup';
import type { Campaign, Character, JournalEntry, SessionNote } from '@/types';

const campaign: Campaign = {
  id: 'c1',
  name: 'Camp',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  version: 2,
  activeCharacterId: 'ch1',
};
const character = {
  id: 'ch1',
  campaignId: 'c1',
  name: 'Hero',
  armorClass: 10,
  savingThrow: 15,
  characterClass: 'Fighter',
  hp: 6,
  weapon: 'Sword',
  physical: 1,
  mental: 0,
  ability: 'x',
  spells: [],
  version: 1,
  updatedAt: '2024-01-01T00:00:00Z',
} as unknown as Character;
const note: SessionNote = { id: 'n1', campaignId: 'c1', text: 'hi', createdAt: '2024-01-02T00:00:00Z' };
const entry: JournalEntry = { id: 'j1', campaignId: 'c1', type: 'ROLL', payload: { a: 1 }, createdAt: '2024-01-03T00:00:00Z' };

let db: LocalStore;
beforeEach(async () => {
  db = new LocalStore(`t-${Math.random()}`);
  await db.campaigns.put(campaign);
  await db.characters.put(character);
  await db.sessionNotes.put(note);
  await db.journal.put(entry);
});

async function exported() {
  const r = await exportCampaign(db, 'c1');
  if (!r.ok || !r.value) throw new Error('export failed');
  return r.value;
}

describe('BackupService', () => {
  it('round-trips through JSON into an empty store', async () => {
    const text = serializeBackup(await exported());
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    const fresh = new LocalStore(`t-${Math.random()}`);
    if (parsed.ok) expect((await importBackup(fresh, parsed.value, 'REPLACE')).ok).toBe(true);
    expect(await fresh.campaigns.get('c1')).toEqual(campaign);
    expect(await fresh.characters.toArray()).toEqual([character]);
    expect(await fresh.sessionNotes.toArray()).toEqual([note]);
    expect(await fresh.journal.toArray()).toEqual([entry]);
  });

  it('rejects invalid JSON, unknown versions and bad structure', async () => {
    const good = await exported();
    const code = (t: string) => {
      const r = parseBackup(t);
      return r.ok ? 'OK' : r.error.code;
    };
    expect(code('{nope')).toBe('INVALID_JSON');
    expect(code(JSON.stringify({ ...good, schemaVersion: 99 }))).toBe('UNKNOWN_SCHEMA_VERSION');
    expect(code(JSON.stringify({ ...good, characters: 'x' }))).toBe('INVALID_STRUCTURE');
    expect(code(JSON.stringify({ ...good, sessionNotes: [{ ...note, campaignId: 'other' }] }))).toBe('INVALID_STRUCTURE');
  });

  it('REPLACE removes entities missing from the backup', async () => {
    const backup = await exported();
    await db.sessionNotes.put({ ...note, id: 'extra' });
    await importBackup(db, backup, 'REPLACE');
    expect((await db.sessionNotes.toArray()).map((n) => n.id)).toEqual(['n1']);
  });

  it('COPY creates a second campaign with new ids and keeps the original', async () => {
    const backup = await exported();
    let i = 0;
    const r = await importBackup(db, backup, 'COPY', () => `new-${++i}`);
    expect(r.ok && r.value.hadConflict).toBe(true);
    expect(await db.campaigns.count()).toBe(2);
    const copyId = r.ok ? r.value.campaignId : '';
    expect(copyId).not.toBe('c1');
    const copy = await db.campaigns.get(copyId);
    const copyChars = await db.characters.where('campaignId').equals(copyId).toArray();
    expect(copyChars).toHaveLength(1);
    expect(copy?.activeCharacterId).toBe(copyChars[0].id);
    expect(await db.characters.get('ch1')).toEqual(character);
  });

  it('leaves the store untouched when the transaction fails', async () => {
    const backup = await exported();
    const bad = { ...backup, journal: [{ ...entry, id: undefined as unknown as string }] };
    const r = await importBackup(db, bad, 'REPLACE');
    expect(r.ok).toBe(false);
    expect(await db.sessionNotes.count()).toBe(1);
    expect(await db.journal.get('j1')).toEqual(entry);
  });
});
