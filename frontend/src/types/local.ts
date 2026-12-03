import type { AttributeModifier, IsoTimestamp } from './shared';

export const LOCAL_SCHEMA_VERSION = 1;

export interface Campaign {
  id: string;
  name: string;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
  /** Mirrors the server version for conflict detection. */
  version: number;
  activeCharacterId?: string;
}

export interface Character {
  id: string;
  campaignId: string;
  name: string;
  armorClass: number;
  savingThrow: number;
  characterClass: string;
  hp: number;
  weapon: string;
  physical: AttributeModifier;
  mental: AttributeModifier;
  ability: string;
  /** Optional field; empty array when unused. */
  spells: string[];
  version: number;
  updatedAt: IsoTimestamp;
}

export interface SessionNote {
  id: string;
  campaignId: string;
  text: string;
  /** Append-only; local edits create a new entry. */
  createdAt: IsoTimestamp;
}

export type JournalEntryType = 'ORACLE' | 'ROLL' | 'EVENT' | 'NPC';

export interface JournalEntry {
  id: string;
  campaignId: string;
  type: JournalEntryType;
  payload: unknown;
  createdAt: IsoTimestamp;
}

export type OutboxEntityType = 'character' | 'campaign' | 'session_note' | 'journal_entry';
export type OutboxOperation = 'UPSERT' | 'APPEND' | 'DELETE';
export type OutboxStatus = 'PENDING' | 'SYNCED' | 'CONFLICT';

export interface OutboxEntry {
  /** uuid v4 generated client-side; the idempotency key. */
  opId: string;
  entityType: OutboxEntityType;
  entityId: string;
  operation: OutboxOperation;
  payload?: unknown;
  /** Version this write was based on. */
  baseVersion?: number;
  clientCreatedAt: IsoTimestamp;
  status: OutboxStatus;
}

export interface LocalBackup {
  schemaVersion: number;
  exportedAt: IsoTimestamp;
  campaign: Campaign;
  characters: Character[];
  sessionNotes: SessionNote[];
  journal: JournalEntry[];
}
