import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createRepositories,
  LocalStore,
  LOCAL_SCHEMA_VERSION,
  requestPersistentStorage,
  toStorageError,
} from '@/data';
import type { Campaign, JournalEntry, SessionNote } from '@/types';

const campaign = (id: string, updatedAt = '2024-01-01T00:00:00Z'): Campaign => ({
  id,
  name: id,
  createdAt: updatedAt,
  updatedAt,
  version: 1,
});

let db: LocalStore;
let repos: ReturnType<typeof createRepositories>;

beforeEach(async () => {
  db = new LocalStore(`test-${crypto.randomUUID()}`);
  repos = createRepositories(db);
});

describe('LocalStore', () => {
  it('declares schema v1 with all tables', () => {
    expect(LOCAL_SCHEMA_VERSION).toBe(1);
    expect(db.verno).toBe(1);
    expect(db.tables.map((t) => t.name).sort()).toEqual(
      ['campaigns', 'characters', 'diagnostics', 'grids', 'journal', 'meta', 'outbox', 'sessionNotes'],
    );
  });

  it('round-trips campaigns and cascades deletes', async () => {
    await repos.campaigns.put(campaign('a'));
    const note: SessionNote = { id: 'n1', campaignId: 'a', text: 't', createdAt: '2024-01-01T00:00:00Z' };
    await repos.sessionNotes.append(note);
    expect((await repos.campaigns.get('a'))).toEqual({ ok: true, value: campaign('a') });
    await repos.campaigns.delete('a');
    expect(await repos.campaigns.get('a')).toEqual({ ok: true, value: undefined });
    expect(await repos.sessionNotes.listByCampaign('a')).toEqual({ ok: true, value: [] });
  });

  it('lists journal entries chronologically per campaign', async () => {
    const e = (id: string, campaignId: string, createdAt: string): JournalEntry => ({
      id, campaignId, type: 'ROLL', payload: null, createdAt,
    });
    await repos.journal.append(e('2', 'a', '2024-01-02T00:00:00Z'));
    await repos.journal.append(e('1', 'a', '2024-01-01T00:00:00Z'));
    await repos.journal.append(e('3', 'b', '2024-01-01T00:00:00Z'));
    const res = await repos.journal.listByCampaign('a');
    expect(res.ok && res.value.map((x) => x.id)).toEqual(['1', '2']);
  });

  it('stores meta values', async () => {
    await repos.meta.set('k', { a: 1 });
    expect(await repos.meta.get('k')).toEqual({ ok: true, value: { a: 1 } });
  });

  it('logs diagnostics locally without network calls', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    await repos.diagnostics.error('boom', new Error('x'));
    const res = await repos.diagnostics.list();
    expect(res.ok && res.value).toHaveLength(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('storage errors and persistence', () => {
  it('maps QuotaExceededError to an application error offering backup', async () => {
    const quota = Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    vi.spyOn(db.campaigns, 'put').mockRejectedValueOnce(quota);
    const res = await repos.campaigns.put(campaign('a'));
    expect(res).toMatchObject({ ok: false, error: { code: 'QUOTA_EXCEEDED', offerBackup: true } });
    expect(toStorageError(new Error('other')).code).toBe('UNKNOWN');
  });

  it('tolerates denial, rejection and missing support', async () => {
    expect(await requestPersistentStorage(undefined, { persist: async () => true })).toBe('granted');
    expect(await requestPersistentStorage(undefined, { persist: async () => false })).toBe('denied');
    expect(await requestPersistentStorage(undefined, { persist: async () => { throw new Error('x'); } })).toBe('denied');
    expect(await requestPersistentStorage(undefined, {} as never)).toBe('unsupported');
  });
});
