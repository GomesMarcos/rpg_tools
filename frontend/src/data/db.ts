import Dexie, { type EntityTable } from 'dexie';
import type { Campaign, Character, IsoTimestamp, JournalEntry, OutboxEntry, SessionNote } from '../types';

export { LOCAL_SCHEMA_VERSION } from '../types';

/** Cached grid metadata; the blobs live in the Cache API. */
export interface GridMeta {
  id: string;
  [field: string]: unknown;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

export type DiagnosticLevel = 'info' | 'warn' | 'error';

export interface DiagnosticEntry {
  id?: number;
  level: DiagnosticLevel;
  message: string;
  context?: unknown;
  createdAt: IsoTimestamp;
}

export class LocalStore extends Dexie {
  campaigns!: EntityTable<Campaign, 'id'>;
  characters!: EntityTable<Character, 'id'>;
  sessionNotes!: EntityTable<SessionNote, 'id'>;
  journal!: EntityTable<JournalEntry, 'id'>;
  outbox!: EntityTable<OutboxEntry, 'opId'>;
  grids!: EntityTable<GridMeta, 'id'>;
  meta!: EntityTable<MetaRecord, 'key'>;
  diagnostics!: EntityTable<DiagnosticEntry, 'id'>;

  constructor(name = 'rpg-tools') {
    super(name);
    this.version(1).stores({
      campaigns: 'id, updatedAt',
      characters: 'id, campaignId',
      sessionNotes: 'id, campaignId, createdAt',
      journal: 'id, campaignId, [campaignId+createdAt]',
      outbox: 'opId, status, clientCreatedAt',
      grids: 'id',
      meta: 'key',
      diagnostics: '++id, level, createdAt',
    });
  }
}
