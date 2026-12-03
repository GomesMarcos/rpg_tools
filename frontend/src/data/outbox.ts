import type { IsoTimestamp, OutboxEntityType, OutboxEntry, OutboxOperation, OutboxStatus, Result } from '../types';
import type { LocalStore } from './db';
import { guard, type StorageError } from './errors';

type R<T> = Promise<Result<T, StorageError>>;

export interface EnqueueWithWriteInput {
  entityType: OutboxEntityType;
  entityId: string;
  operation: OutboxOperation;
  payload?: unknown;
  /** Server version this write is based on (required by the server for versioned UPSERTs). */
  baseVersion?: number;
  /** Local write to run atomically with the outbox insert (e.g. `db.characters.put(c)`). */
  write: () => Promise<unknown>;
  /** Injectable clock for tests. */
  now?: () => IsoTimestamp;
}

/**
 * Runs the entity write and creates the PENDING OutboxEntry in one Dexie transaction:
 * either both persist or neither does. Returns the created entry.
 */
export function enqueueWithWrite(db: LocalStore, input: EnqueueWithWriteInput): R<OutboxEntry> {
  return guard(() =>
    db.transaction(
      'rw',
      [db.campaigns, db.characters, db.sessionNotes, db.journal, db.outbox],
      async () => {
        await input.write();
        const entry: OutboxEntry = {
          opId: crypto.randomUUID(),
          entityType: input.entityType,
          entityId: input.entityId,
          operation: input.operation,
          clientCreatedAt: (input.now ?? (() => new Date().toISOString()))(),
          status: 'PENDING',
        };
        if (input.payload !== undefined) entry.payload = input.payload;
        if (input.baseVersion !== undefined) entry.baseVersion = input.baseVersion;
        await db.outbox.add(entry);
        return entry;
      },
    ),
  );
}

export class OutboxQueue {
  constructor(private readonly db: LocalStore) {}

  /** PENDING entries, oldest first (by clientCreatedAt). */
  listPending(limit?: number): R<OutboxEntry[]> {
    return guard(async () => {
      const entries = await this.db.outbox.where('status').equals('PENDING').sortBy('clientCreatedAt');
      return limit === undefined ? entries : entries.slice(0, limit);
    });
  }

  listByStatus(status: OutboxStatus): R<OutboxEntry[]> {
    return guard(() => this.db.outbox.where('status').equals(status).sortBy('clientCreatedAt'));
  }

  get(opId: string): R<OutboxEntry | undefined> {
    return guard(() => this.db.outbox.get(opId));
  }

  /** Updates the status of the given entries; unknown opIds are ignored. Returns the number updated. */
  setStatus(opIds: string[], status: OutboxStatus): R<number> {
    return guard(() => this.db.outbox.where('opId').anyOf(opIds).modify({ status }));
  }

  /**
   * Re-queues a conflicted entry with an updated baseVersion ("keep local").
   * Returns false when the entry does not exist.
   */
  requeueWithBaseVersion(opId: string, baseVersion: number): R<boolean> {
    return guard(async () => (await this.db.outbox.update(opId, { status: 'PENDING', baseVersion })) === 1);
  }

  /**
   * Deletes SYNCED entries whose clientCreatedAt is older than `olderThan`.
   * PENDING and CONFLICT entries are never removed. Returns the number deleted.
   */
  compactSynced(olderThan: IsoTimestamp): R<number> {
    return guard(() =>
      this.db.outbox
        .where('status')
        .equals('SYNCED')
        .filter((e) => e.clientCreatedAt < olderThan)
        .delete(),
    );
  }
}
