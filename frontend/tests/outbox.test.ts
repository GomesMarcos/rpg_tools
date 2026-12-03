import { beforeEach, describe, expect, it } from 'vitest';
import { enqueueWithWrite, LocalStore, OutboxQueue } from '@/data';
import type { Campaign } from '@/types';

const campaign = (id: string): Campaign => ({
  id,
  name: id,
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  version: 1,
});

let db: LocalStore;
let queue: OutboxQueue;

const enqueue = (id: string, at: string) =>
  enqueueWithWrite(db, {
    entityType: 'campaign',
    entityId: id,
    operation: 'UPSERT',
    payload: campaign(id),
    baseVersion: 1,
    write: () => db.campaigns.put(campaign(id)),
    now: () => at,
  });

beforeEach(() => {
  db = new LocalStore(`test-${crypto.randomUUID()}`);
  queue = new OutboxQueue(db);
});

describe('outbox', () => {
  it('writes entity and PENDING entry together', async () => {
    const res = await enqueue('a', '2024-01-02T00:00:00Z');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.status).toBe('PENDING');
    expect(res.value.baseVersion).toBe(1);
    expect(res.value.opId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await db.campaigns.get('a')).toBeDefined();
    expect(await db.outbox.get(res.value.opId)).toEqual(res.value);
  });

  it('rolls back the entity write when the outbox insert fails', async () => {
    const original = crypto.randomUUID;
    crypto.randomUUID = () => {
      throw new Error('boom');
    };
    try {
      const res = await enqueue('a', '2024-01-02T00:00:00Z');
      expect(res.ok).toBe(false);
    } finally {
      crypto.randomUUID = original;
    }
    expect(await db.campaigns.get('a')).toBeUndefined();
    expect(await db.outbox.count()).toBe(0);
  });

  it('lists pending ordered by clientCreatedAt, updates status and compacts old SYNCED', async () => {
    const late = await enqueue('late', '2024-01-03T00:00:00Z');
    const early = await enqueue('early', '2024-01-01T00:00:00Z');
    const mid = await enqueue('mid', '2024-01-02T00:00:00Z');
    if (!late.ok || !early.ok || !mid.ok) throw new Error('enqueue failed');

    const pending = await queue.listPending();
    expect(pending.ok && pending.value.map((e) => e.entityId)).toEqual(['early', 'mid', 'late']);

    await queue.setStatus([early.value.opId, mid.value.opId], 'SYNCED');
    const left = await queue.listPending();
    expect(left.ok && left.value.map((e) => e.entityId)).toEqual(['late']);

    const removed = await queue.compactSynced('2024-01-02T00:00:00Z');
    expect(removed).toEqual({ ok: true, value: 1 });
    expect(await db.outbox.count()).toBe(2);
  });
});
