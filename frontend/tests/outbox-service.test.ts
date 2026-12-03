import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DiagnosticLogger, enqueueWithWrite, LocalStore, OutboxQueue } from '@/data';
import { ApiClient, OutboxService } from '@/services';
import type { Campaign, Character } from '@/types';

const CID = '11111111-1111-4111-8111-111111111111';
const CHID = '22222222-2222-4222-8222-222222222222';
const T = (n: number) => `2024-01-01T00:00:0${n}Z`;

const campaign: Campaign = { id: CID, name: 'C', createdAt: T(0), updatedAt: T(0), version: 0 };
const character: Character = {
  id: CHID,
  campaignId: CID,
  name: 'Hero',
  armorClass: 12,
  savingThrow: 14,
  characterClass: 'Guerreiro',
  hp: 5,
  weapon: 'Espada',
  physical: 1,
  mental: 0,
  ability: 'x',
  spells: [],
  version: 1,
  updatedAt: T(0),
};

type Body = { campaign_id: string; entries: { op_id: string; base_version: number | null }[] };
type Reply = { status: number; json?: unknown } | Error;

let db: LocalStore;
let queue: OutboxQueue;
let calls: { url: string; init: RequestInit }[];
let respond: (url: string, body: Body) => Reply;
let online: boolean;
let api: ApiClient;
let svc: OutboxService;
const sleep = vi.fn(async (_ms: number) => {});

const mkApi = () =>
  new ApiClient({
    baseUrl: '/api',
    isOnline: () => online,
    getCsrfToken: () => 'tok',
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const r = respond(url, init.body ? (JSON.parse(init.body as string) as Body) : (undefined as unknown as Body));
      if (r instanceof Error) throw r;
      return { ok: r.status < 400, status: r.status, json: async () => r.json } as Response;
    }) as unknown as typeof fetch,
  });

const addChar = (at: string, base: number) =>
  enqueueWithWrite(db, {
    entityType: 'character',
    entityId: CHID,
    operation: 'UPSERT',
    payload: character,
    baseVersion: base,
    write: () => db.characters.put(character),
    now: () => at,
  });
const addNote = (id: string, at: string) =>
  enqueueWithWrite(db, {
    entityType: 'session_note',
    entityId: id,
    operation: 'APPEND',
    payload: { id, campaignId: CID, text: 't', createdAt: at },
    write: async () => {},
    now: () => at,
  });

const all =
  (status: string, extra: Record<string, unknown> = {}) =>
  (_u: string, body: Body): Reply => ({
    status: 200,
    json: { server_time: T(9), results: body.entries.map((e) => ({ op_id: e.op_id, status, ...extra })) },
  });

const body = (i: number) => JSON.parse(calls[i]!.init.body as string) as Body & { entries: Record<string, unknown>[] };

beforeEach(() => {
  db = new LocalStore(`test-${crypto.randomUUID()}`);
  queue = new OutboxQueue(db);
  calls = [];
  online = true;
  sleep.mockClear();
  api = mkApi();
  api.setSession({ id: 1, username: 'u' });
  svc = new OutboxService(db, api, {
    sleep,
    baseDelayMs: 100,
    maxDelayMs: 350,
    maxRetries: 3,
    diagnostics: new DiagnosticLogger(db),
  });
});

describe('OutboxService.sync', () => {
  it('never calls the network when offline or unauthenticated', async () => {
    await addNote('n1', T(1));
    online = false;
    expect((await svc.sync()).error?.code).toBe('OFFLINE');
    online = true;
    api.logout();
    expect((await svc.sync()).error?.code).toBe('NOT_AUTHENTICATED');
    expect(calls).toHaveLength(0);
    expect(await db.outbox.where('status').equals('PENDING').count()).toBe(1);
  });

  it('sends snake_case wire entries grouped by campaign and marks them SYNCED', async () => {
    await addChar(T(1), 1);
    await addNote('n1', T(2));
    respond = all('APPLIED');
    const s = await svc.sync();
    expect(s).toMatchObject({ synced: 2, pending: 0 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('/api/sync');
    expect(body(0).campaign_id).toBe(CID);
    expect(body(0).entries[0]).toMatchObject({
      entity_type: 'character',
      base_version: 1,
      payload: { armor_class: 12, character_class: 'Guerreiro' },
    });
    expect((calls[0]!.init.headers as Record<string, string>)['X-CSRFToken']).toBe('tok');
  });

  it('treats ALREADY_PROCESSED as synced', async () => {
    await addNote('n1', T(1));
    respond = all('ALREADY_PROCESSED');
    expect((await svc.sync()).synced).toBe(1);
    expect(await db.outbox.where('status').equals('SYNCED').count()).toBe(1);
  });

  it('logs REJECTED to diagnostics and keeps the entry PENDING', async () => {
    await addNote('n1', T(1));
    respond = all('REJECTED', { reason: 'bad' });
    expect(await svc.sync()).toMatchObject({ rejected: 1, pending: 1 });
    const logs = await new DiagnosticLogger(db).list();
    expect(logs.ok && logs.value.some((l) => l.level === 'error' && l.message.includes('rejected'))).toBe(true);
  });

  it('retries network failures with exponential backoff, then stops', async () => {
    await addNote('n1', T(1));
    respond = () => new Error('down');
    const s = await svc.sync();
    expect(s.error?.code).toBe('NETWORK');
    expect(calls).toHaveLength(4);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([100, 200, 350]);
    expect(s.pending).toBe(1);
  });

  it('recovers when a retry succeeds', async () => {
    await addNote('n1', T(1));
    let n = 0;
    respond = (u, b) => (n++ < 1 ? { status: 503 } : all('APPLIED')(u, b));
    expect((await svc.sync()).synced).toBe(1);
  });

  it('does not retry 4xx errors', async () => {
    await addNote('n1', T(1));
    respond = () => ({ status: 422, json: { detail: 'nope' } });
    const s = await svc.sync();
    expect(s.error).toMatchObject({ code: 'HTTP', status: 422 });
    expect(calls).toHaveLength(1);
  });

  it('never puts two writes to one versioned entity in a batch and rebases the second', async () => {
    await addChar(T(1), 1);
    await addChar(T(2), 1);
    respond = all('APPLIED', { server_version: 2 });
    expect((await svc.sync()).synced).toBe(2);
    expect(calls).toHaveLength(2);
    expect(body(1).entries[0]!.base_version).toBe(2);
  });
});

describe('conflicts', () => {
  const conflict = (_u: string, b: Body): Reply => ({
    status: 200,
    json: {
      server_time: T(9),
      results: b.entries.map((e) => ({
        op_id: e.op_id,
        status: 'CONFLICT',
        server_version: 5,
        server_payload: {
          id: CHID,
          name: 'Server',
          armor_class: 9,
          saving_throw: 9,
          character_class: 'Mago',
          hp: 3,
          weapon: 'w',
          physical: 0,
          mental: 0,
          ability: 'a',
          spells: [],
          version: 5,
          updated_at: T(5),
        },
      })),
    },
  });

  it('exposes the server version and supports keep-local with a fresh opId', async () => {
    const e = await addChar(T(1), 1);
    respond = conflict;
    expect((await svc.sync()).conflicts).toBe(1);
    const list = await svc.listConflicts();
    expect(list.ok && list.value[0]).toMatchObject({ serverVersion: 5, serverEntity: { name: 'Server', version: 5 } });

    const opId = e.ok ? e.value.opId : '';
    expect(await svc.resolveKeepLocal(opId)).toEqual({ ok: true, value: true });
    const pending = await queue.listPending();
    expect(pending.ok && pending.value).toHaveLength(1);
    expect(pending.ok && pending.value[0]).toMatchObject({ baseVersion: 5, status: 'PENDING' });
    expect(pending.ok && pending.value[0]!.opId).not.toBe(opId);
  });

  it('accept-server overwrites the local entity and closes the entry', async () => {
    const e = await addChar(T(1), 1);
    respond = conflict;
    await svc.sync();
    expect(await svc.resolveAcceptServer(e.ok ? e.value.opId : '')).toEqual({ ok: true, value: true });
    expect((await db.characters.get(CHID))?.name).toBe('Server');
    expect(await db.outbox.where('status').anyOf('PENDING', 'CONFLICT').count()).toBe(0);
  });
});

describe('pullCampaign', () => {
  const detail = {
    id: CID,
    name: 'Remote',
    version: 3,
    created_at: T(0),
    updated_at: T(1),
    characters: [
      {
        id: CHID,
        name: 'R',
        armor_class: 1,
        saving_throw: 2,
        character_class: 'c',
        hp: 4,
        weapon: 'w',
        physical: 1,
        mental: -1,
        ability: 'a',
        spells: ['x'],
        version: 2,
        updated_at: T(1),
      },
    ],
    notes: [{ id: 'n1', text: 'hi', created_at: T(1) }],
    journal: [{ id: 'j1', entry_type: 'ROLL', payload: { a: 1 }, created_at: T(1) }],
  };

  it('replaces the local campaign with the server state', async () => {
    await db.campaigns.put(campaign);
    await db.characters.put({ ...character, id: 'old' });
    respond = () => ({ status: 200, json: detail });
    const r = await svc.pullCampaign(CID);
    expect(r.ok && r.value).toMatchObject({ name: 'Remote', version: 3 });
    expect(calls[0]!.url).toBe(`/api/campaigns/${CID}`);
    expect((await db.characters.toArray()).map((c) => c.id)).toEqual([CHID]);
    expect(await db.journal.get('j1')).toMatchObject({ type: 'ROLL', campaignId: CID });
  });

  it('refuses to overwrite unsynced local changes unless forced', async () => {
    await addNote('n1', T(1));
    respond = () => ({ status: 200, json: detail });
    expect(await svc.pullCampaign(CID)).toMatchObject({ ok: false, error: { code: 'PENDING_CHANGES' } });
    expect(calls).toHaveLength(0);
    expect((await svc.pullCampaign(CID, { force: true })).ok).toBe(true);
    expect(await db.outbox.count()).toBe(0);
  });

  it('does not call the network when offline', async () => {
    online = false;
    expect(await svc.pullCampaign(CID)).toMatchObject({ ok: false, error: { code: 'OFFLINE' } });
    expect(calls).toHaveLength(0);
  });
});

describe('ApiClient', () => {
  it('logs in, then allows authenticated calls; 401 clears the session', async () => {
    const a = mkApi();
    expect(await a.getSubscription()).toMatchObject({ ok: false, error: { code: 'NOT_AUTHENTICATED' } });
    respond = () => ({ status: 200, json: { id: 1, username: 'u' } });
    expect((await a.login({ username: 'u', password: 'p' })).ok).toBe(true);
    expect(a.isAuthenticated()).toBe(true);
    respond = () => ({ status: 401, json: { detail: 'x' } });
    await a.listCampaigns();
    expect(a.isAuthenticated()).toBe(false);
  });
});
