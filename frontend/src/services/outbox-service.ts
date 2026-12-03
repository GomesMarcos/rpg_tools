import { DiagnosticLogger, guard, OutboxQueue, type LocalStore, type StorageError } from '../data';
import { err, ok, type Campaign, type Character, type OutboxEntry, type Result } from '../types';
import type { ApiClient, ApiError, OutboxEntryIn, SyncEntryResult } from './api';
import { campaignFromWire, characterFromWire, snapshotFromWire, toWireEntry } from './sync-mappers';
import type { CampaignWire, CharacterWire } from './api';

/**
 * Push/pull protocol of Design §3.3 and §4.3. The service never touches the network
 * while the browser is offline or the user is not authenticated (Requirement 15.13).
 */

export type SyncErrorCode =
  | 'OFFLINE'
  | 'NOT_AUTHENTICATED'
  | 'NETWORK'
  | 'HTTP'
  | 'STORAGE'
  | 'NOT_FOUND'
  | 'PENDING_CHANGES';

export interface SyncError {
  code: SyncErrorCode;
  message: string;
  status?: number;
}

export interface SyncSummary {
  /** Entries marked SYNCED (APPLIED + ALREADY_PROCESSED). */
  synced: number;
  conflicts: number;
  rejected: number;
  /** PENDING entries still in the queue after the run. */
  pending: number;
  /** Set when the run stopped early. Remaining entries stay PENDING. */
  error?: SyncError;
}

/** A CONFLICT entry plus the server state the player must choose against. */
export interface SyncConflict {
  entry: OutboxEntry;
  campaignId: string;
  serverVersion: number;
  /** Server state converted to the local shape. */
  serverEntity: Campaign | Character | undefined;
}

export interface OutboxServiceOptions {
  diagnostics?: DiagnosticLogger;
  batchSize?: number;
  /** Retries after the first failed attempt, for network failures and 5xx. */
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

interface StoredConflict {
  campaignId: string;
  serverVersion: number;
  serverPayload: unknown;
}

const conflictKey = (opId: string) => `sync.conflict.${opId}`;
const isVersioned = (e: OutboxEntry) => e.entityType === 'campaign' || e.entityType === 'character';

class StorageFailure extends Error {
  constructor(readonly storage: StorageError) {
    super(storage.message);
  }
}
function must<T>(r: Result<T, StorageError>): T {
  if (!r.ok) throw new StorageFailure(r.error);
  return r.value;
}

function isRetryable(e: ApiError): boolean {
  return e.code === 'NETWORK' || (e.code === 'HTTP' && (e.status === undefined || e.status >= 500 || e.status === 408 || e.status === 429));
}

function toSyncError(e: ApiError): SyncError {
  const out: SyncError = { code: e.code, message: e.message };
  if (e.status !== undefined) out.status = e.status;
  return out;
}

export class OutboxService {
  private readonly queue: OutboxQueue;
  private readonly diagnostics: DiagnosticLogger;
  private readonly batchSize: number;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private running: Promise<SyncSummary> | null = null;

  constructor(
    private readonly db: LocalStore,
    private readonly api: ApiClient,
    options: OutboxServiceOptions = {},
  ) {
    this.queue = new OutboxQueue(db);
    this.diagnostics = options.diagnostics ?? new DiagnosticLogger(db);
    this.batchSize = options.batchSize ?? 50;
    this.maxRetries = options.maxRetries ?? 5;
    this.baseDelayMs = options.baseDelayMs ?? 1000;
    this.maxDelayMs = options.maxDelayMs ?? 30_000;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** Delay before retry number `attempt` (0-based): base * 2^attempt, capped. */
  backoffDelay(attempt: number): number {
    return Math.min(this.baseDelayMs * 2 ** attempt, this.maxDelayMs);
  }

  /** Runs a push of all PENDING entries. Concurrent calls share the same run. */
  sync(): Promise<SyncSummary> {
    this.running ??= this.runSync().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Triggers `sync()` whenever the browser regains connectivity. Returns a stop function. */
  startAutoSync(target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): () => void {
    const handler = () => void this.sync();
    target.addEventListener('online', handler);
    return () => target.removeEventListener('online', handler);
  }

  // --- Conflict handling ---

  async listConflicts(): Promise<Result<SyncConflict[], StorageError>> {
    return guard(async () => {
      const entries = must(await this.queue.listByStatus('CONFLICT'));
      const out: SyncConflict[] = [];
      for (const entry of entries) {
        const stored = must(await this.readConflict(entry.opId));
        if (!stored) continue;
        out.push({
          entry,
          campaignId: stored.campaignId,
          serverVersion: stored.serverVersion,
          serverEntity: this.serverEntity(entry, stored),
        });
      }
      return out;
    });
  }

  /**
   * "Keep local": resends the local change on top of the server version. The server
   * remembers the conflicted `opId` and would answer ALREADY_PROCESSED, so the entry is
   * replaced by a copy with a fresh `opId`, the server `baseVersion` and status PENDING.
   * Returns false when the entry has no stored conflict.
   */
  async resolveKeepLocal(opId: string): Promise<Result<boolean, StorageError>> {
    return guard(async () => {
      const entry = must(await this.queue.get(opId));
      const stored = must(await this.readConflict(opId));
      if (!entry || entry.status !== 'CONFLICT' || !stored) return false;
      await this.db.transaction('rw', [this.db.outbox, this.db.meta], async () => {
        await this.db.outbox.delete(opId);
        await this.db.outbox.add({
          ...entry,
          opId: crypto.randomUUID(),
          baseVersion: stored.serverVersion,
          status: 'PENDING',
        });
        await this.db.meta.delete(conflictKey(opId));
      });
      return true;
    });
  }

  /** "Accept server": overwrites the local entity with the server state and drops the local change. */
  async resolveAcceptServer(opId: string): Promise<Result<boolean, StorageError>> {
    return guard(async () => {
      const entry = must(await this.queue.get(opId));
      const stored = must(await this.readConflict(opId));
      if (!entry || entry.status !== 'CONFLICT' || !stored) return false;
      const server = this.serverEntity(entry, stored);
      await this.db.transaction('rw', [this.db.outbox, this.db.meta, this.db.campaigns, this.db.characters], async () => {
        if (server && entry.entityType === 'campaign') {
          const existing = await this.db.campaigns.get(entry.entityId);
          await this.db.campaigns.put({ ...(server as Campaign), ...(existing?.activeCharacterId ? { activeCharacterId: existing.activeCharacterId } : {}) });
        } else if (server && entry.entityType === 'character') {
          await this.db.characters.put(server as Character);
        }
        await this.db.outbox.update(opId, { status: 'SYNCED' });
        await this.db.meta.delete(conflictKey(opId));
      });
      return true;
    });
  }

  // --- Pull ---

  /**
   * Replaces the local copy of a campaign with the server state (new device or manual pull).
   * Refuses when the campaign has PENDING or CONFLICT local changes unless `force` is set.
   */
  async pullCampaign(campaignId: string, options: { force?: boolean } = {}): Promise<Result<Campaign, SyncError>> {
    if (!this.api.isOnline()) return err({ code: 'OFFLINE', message: 'Device is offline.' });
    if (!this.api.isAuthenticated()) return err({ code: 'NOT_AUTHENTICATED', message: 'Not logged in.' });
    try {
      if (!options.force) {
        const open = [...must(await this.queue.listPending()), ...must(await this.queue.listByStatus('CONFLICT'))];
        for (const e of open) {
          if ((await this.campaignIdOf(e)) === campaignId) {
            return err({ code: 'PENDING_CHANGES', message: 'Campaign has local changes that were not synced.' });
          }
        }
      }
      const res = await this.api.getCampaign(campaignId);
      if (!res.ok) {
        const e = toSyncError(res.error);
        if (res.error.status === 404) e.code = 'NOT_FOUND';
        return err(e);
      }
      const existing = await this.db.campaigns.get(campaignId);
      const snap = snapshotFromWire(res.value, existing);
      if (existing?.activeCharacterId && !snap.characters.some((c) => c.id === existing.activeCharacterId)) {
        delete snap.campaign.activeCharacterId;
      }
      await this.db.transaction(
        'rw',
        [this.db.campaigns, this.db.characters, this.db.sessionNotes, this.db.journal, this.db.outbox, this.db.meta],
        async () => {
          await this.db.characters.where('campaignId').equals(campaignId).delete();
          await this.db.sessionNotes.where('campaignId').equals(campaignId).delete();
          await this.db.journal.where('campaignId').equals(campaignId).delete();
          await this.db.campaigns.put(snap.campaign);
          await this.db.characters.bulkPut(snap.characters);
          await this.db.sessionNotes.bulkPut(snap.sessionNotes);
          await this.db.journal.bulkPut(snap.journal);
          if (options.force) {
            // Discard the unsynced local changes the pull just overwrote.
            const stale: string[] = [];
            const open = await this.db.outbox.where('status').anyOf('PENDING', 'CONFLICT').toArray();
            for (const e of open) if ((await this.campaignIdOf(e)) === campaignId) stale.push(e.opId);
            await this.db.outbox.bulkDelete(stale);
            await this.db.meta.bulkDelete(stale.map(conflictKey));
          }
        },
      );
      return ok(snap.campaign);
    } catch (e) {
      return err(this.toStorageSyncError(e));
    }
  }

  // --- Push internals ---

  private async runSync(): Promise<SyncSummary> {
    const summary: SyncSummary = { synced: 0, conflicts: 0, rejected: 0, pending: 0 };
    try {
      const pre = this.precondition();
      if (pre) summary.error = pre;
      else {
        const groups = await this.groupPending();
        for (const [campaignId, entries] of groups) {
          const stopped = await this.pushCampaign(campaignId, entries, summary);
          if (stopped) {
            summary.error = stopped;
            break;
          }
        }
      }
      summary.pending = must(await this.queue.listPending()).length;
    } catch (e) {
      summary.error = this.toStorageSyncError(e);
    }
    return summary;
  }

  private precondition(): SyncError | undefined {
    if (!this.api.isOnline()) return { code: 'OFFLINE', message: 'Device is offline.' };
    if (!this.api.isAuthenticated()) return { code: 'NOT_AUTHENTICATED', message: 'Not logged in.' };
    return undefined;
  }

  private async groupPending(): Promise<Map<string, OutboxEntry[]>> {
    const groups = new Map<string, OutboxEntry[]>();
    for (const entry of must(await this.queue.listPending())) {
      const campaignId = await this.campaignIdOf(entry);
      if (!campaignId) {
        await this.diagnostics.warn('Outbox entry skipped: campaign could not be determined', { opId: entry.opId });
        continue;
      }
      const list = groups.get(campaignId) ?? [];
      list.push(entry);
      groups.set(campaignId, list);
    }
    return groups;
  }

  private async pushCampaign(campaignId: string, entries: OutboxEntry[], summary: SyncSummary): Promise<SyncError | undefined> {
    let remaining = entries;
    while (remaining.length > 0) {
      const batch = this.takeBatch(remaining);
      remaining = remaining.slice(batch.length);
      const sent: OutboxEntryIn[] = batch.map(toWireEntry);
      const res = await this.sendWithRetry(campaignId, sent);
      if (!res.ok) return res.error;
      const byOp = new Map(res.value.map((r) => [r.op_id, r]));
      for (const entry of batch) {
        const result = byOp.get(entry.opId);
        if (result) await this.applyResult(campaignId, entry, result, remaining, summary);
      }
    }
    return undefined;
  }

  /** Takes up to `batchSize` entries, stopping before a second write to the same versioned entity. */
  private takeBatch(entries: OutboxEntry[]): OutboxEntry[] {
    const batch: OutboxEntry[] = [];
    const versionedIds = new Set<string>();
    for (const e of entries) {
      if (batch.length >= this.batchSize) break;
      if (isVersioned(e)) {
        if (versionedIds.has(e.entityId)) break;
        versionedIds.add(e.entityId);
      }
      batch.push(e);
    }
    return batch;
  }

  private async sendWithRetry(campaignId: string, entries: OutboxEntryIn[]): Promise<Result<SyncEntryResult[], SyncError>> {
    for (let attempt = 0; ; attempt++) {
      const pre = this.precondition();
      if (pre) return err(pre);
      const res = await this.api.sync({ campaign_id: campaignId, entries });
      if (res.ok) return ok(res.value.results);
      if (!isRetryable(res.error) || attempt >= this.maxRetries) {
        await this.diagnostics.warn('Sync request failed', { error: res.error, attempt });
        return err(toSyncError(res.error));
      }
      await this.sleep(this.backoffDelay(attempt));
    }
  }

  private async applyResult(
    campaignId: string,
    entry: OutboxEntry,
    result: SyncEntryResult,
    later: OutboxEntry[],
    summary: SyncSummary,
  ): Promise<void> {
    switch (result.status) {
      case 'APPLIED':
      case 'ALREADY_PROCESSED': {
        must(await this.queue.setStatus([entry.opId], 'SYNCED'));
        summary.synced++;
        if (result.status === 'APPLIED' && result.server_version != null && isVersioned(entry)) {
          await this.adoptServerVersion(entry, result.server_version, later);
        }
        return;
      }
      case 'CONFLICT': {
        const stored: StoredConflict = {
          campaignId,
          serverVersion: result.server_version ?? 0,
          serverPayload: result.server_payload ?? null,
        };
        await this.db.transaction('rw', [this.db.outbox, this.db.meta], async () => {
          must(await this.queue.setStatus([entry.opId], 'CONFLICT'));
          await this.db.meta.put({ key: conflictKey(entry.opId), value: stored });
        });
        summary.conflicts++;
        return;
      }
      case 'REJECTED': {
        // Kept PENDING for manual review (Design §4.3); not retried within this run.
        await this.diagnostics.error('Sync entry rejected by server', {
          opId: entry.opId,
          entityType: entry.entityType,
          entityId: entry.entityId,
          reason: result.reason ?? null,
        });
        summary.rejected++;
        return;
      }
    }
  }

  /** Mirrors the new server version locally and rebases queued writes that were based on the same version. */
  private async adoptServerVersion(entry: OutboxEntry, version: number, later: OutboxEntry[]): Promise<void> {
    if (entry.entityType === 'campaign') await this.db.campaigns.update(entry.entityId, { version });
    else await this.db.characters.update(entry.entityId, { version });
    const base = entry.baseVersion ?? 0;
    for (const e of later) {
      if (e.entityType === entry.entityType && e.entityId === entry.entityId && (e.baseVersion ?? 0) === base) {
        e.baseVersion = version;
        await this.db.outbox.update(e.opId, { baseVersion: version });
      }
    }
  }

  // --- Helpers ---

  private readConflict(opId: string): Promise<Result<StoredConflict | undefined, StorageError>> {
    return guard(async () => (await this.db.meta.get(conflictKey(opId)))?.value as StoredConflict | undefined);
  }

  private serverEntity(entry: OutboxEntry, stored: StoredConflict): Campaign | Character | undefined {
    if (typeof stored.serverPayload !== 'object' || stored.serverPayload === null) return undefined;
    if (entry.entityType === 'campaign') return campaignFromWire(stored.serverPayload as CampaignWire);
    if (entry.entityType === 'character') return characterFromWire(stored.serverPayload as CharacterWire, stored.campaignId);
    return undefined;
  }

  /** Resolves the campaign an entry belongs to, from its payload or the local store. */
  private async campaignIdOf(entry: OutboxEntry): Promise<string | undefined> {
    if (entry.entityType === 'campaign') return entry.entityId;
    const p = entry.payload as { campaignId?: unknown } | undefined;
    if (p && typeof p.campaignId === 'string') return p.campaignId;
    const row =
      entry.entityType === 'character'
        ? await this.db.characters.get(entry.entityId)
        : entry.entityType === 'session_note'
          ? await this.db.sessionNotes.get(entry.entityId)
          : await this.db.journal.get(entry.entityId);
    return row?.campaignId;
  }

  private toStorageSyncError(e: unknown): SyncError {
    if (e instanceof StorageFailure) return { code: 'STORAGE', message: e.storage.message };
    return { code: 'STORAGE', message: e instanceof Error ? e.message : String(e) };
  }
}
