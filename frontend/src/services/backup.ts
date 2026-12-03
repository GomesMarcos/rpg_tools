import { toStorageError, type LocalStore, type StorageError } from '../data';
import {
  err,
  LOCAL_SCHEMA_VERSION,
  ok,
  type Campaign,
  type Character,
  type JournalEntry,
  type LocalBackup,
  type Result,
  type SessionNote,
} from '../types';

export type BackupErrorCode = 'INVALID_JSON' | 'UNKNOWN_SCHEMA_VERSION' | 'INVALID_STRUCTURE';

export interface BackupError {
  code: BackupErrorCode;
  message: string;
}

export type ImportStrategy = 'REPLACE' | 'COPY';

export interface ImportOutcome {
  /** Id of the campaign as stored after the import (new id when strategy is COPY and a conflict existed). */
  campaignId: string;
  /** True when a campaign with the same id already existed. */
  hadConflict: boolean;
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function isCampaign(v: unknown): v is Campaign {
  return (
    isRec(v) &&
    isStr(v.id) &&
    isStr(v.name) &&
    isStr(v.createdAt) &&
    isStr(v.updatedAt) &&
    isNum(v.version) &&
    (v.activeCharacterId === undefined || isStr(v.activeCharacterId))
  );
}

function isCharacter(v: unknown): v is Character {
  return (
    isRec(v) &&
    isStr(v.id) &&
    isStr(v.campaignId) &&
    isStr(v.name) &&
    isNum(v.armorClass) &&
    isNum(v.savingThrow) &&
    isStr(v.characterClass) &&
    isNum(v.hp) &&
    isStr(v.weapon) &&
    isNum(v.physical) &&
    isNum(v.mental) &&
    isStr(v.ability) &&
    Array.isArray(v.spells) &&
    v.spells.every(isStr) &&
    isNum(v.version) &&
    isStr(v.updatedAt)
  );
}

function isNote(v: unknown): v is SessionNote {
  return isRec(v) && isStr(v.id) && isStr(v.campaignId) && isStr(v.text) && isStr(v.createdAt);
}

const JOURNAL_TYPES = ['ORACLE', 'ROLL', 'EVENT', 'NPC'];
function isJournalEntry(v: unknown): v is JournalEntry {
  return (
    isRec(v) && isStr(v.id) && isStr(v.campaignId) && isStr(v.type) && JOURNAL_TYPES.includes(v.type) && isStr(v.createdAt)
  );
}

const invalid = (message: string): Result<never, BackupError> => err({ code: 'INVALID_STRUCTURE', message });

/** Builds a LocalBackup of the selected campaign (Requirement 15.2). Returns null when the campaign does not exist. */
export async function exportCampaign(
  db: LocalStore,
  campaignId: string,
  now: () => Date = () => new Date(),
): Promise<Result<LocalBackup | null, StorageError>> {
  try {
    return ok(
      await db.transaction('r', [db.campaigns, db.characters, db.sessionNotes, db.journal], async () => {
        const campaign = await db.campaigns.get(campaignId);
        if (!campaign) return null;
        const [characters, sessionNotes, journal] = await Promise.all([
          db.characters.where('campaignId').equals(campaignId).toArray(),
          db.sessionNotes.where('campaignId').equals(campaignId).sortBy('createdAt'),
          db.journal.where('campaignId').equals(campaignId).sortBy('createdAt'),
        ]);
        return {
          schemaVersion: LOCAL_SCHEMA_VERSION,
          exportedAt: now().toISOString(),
          campaign,
          characters,
          sessionNotes,
          journal,
        };
      }),
    );
  } catch (e) {
    return err(toStorageError(e));
  }
}

/** Serializes a backup to the JSON file content. */
export function serializeBackup(backup: LocalBackup): string {
  return JSON.stringify(backup, null, 2);
}

/** Parses and validates backup file content. Never touches the store (Requirement 15.4). */
export function parseBackup(text: string): Result<LocalBackup, BackupError> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return err({ code: 'INVALID_JSON', message: 'The backup file is not valid JSON.' });
  }
  if (!isRec(data)) return invalid('The backup root must be an object.');
  if (data.schemaVersion !== LOCAL_SCHEMA_VERSION) {
    return err({
      code: 'UNKNOWN_SCHEMA_VERSION',
      message: `Unknown backup schema version: ${String(data.schemaVersion)}.`,
    });
  }
  if (!isStr(data.exportedAt)) return invalid('Missing exportedAt.');
  if (!isCampaign(data.campaign)) return invalid('Invalid campaign.');
  const { characters, sessionNotes, journal } = data;
  if (!Array.isArray(characters) || !characters.every(isCharacter)) return invalid('Invalid characters.');
  if (!Array.isArray(sessionNotes) || !sessionNotes.every(isNote)) return invalid('Invalid sessionNotes.');
  if (!Array.isArray(journal) || !journal.every(isJournalEntry)) return invalid('Invalid journal.');
  const campaignId = data.campaign.id;
  const all = [...characters, ...sessionNotes, ...journal];
  if (all.some((x) => x.campaignId !== campaignId)) return invalid('An entity does not belong to the campaign.');
  if (new Set(all.map((x) => x.id)).size !== all.length) return invalid('Duplicate entity ids.');
  return ok(data as unknown as LocalBackup);
}

function remapForCopy(backup: LocalBackup, newId: () => string): LocalBackup {
  const campaignId = newId();
  const charIds = new Map<string, string>();
  const characters = backup.characters.map((c) => {
    const id = newId();
    charIds.set(c.id, id);
    return { ...c, id, campaignId };
  });
  const campaign: Campaign = { ...backup.campaign, id: campaignId };
  if (campaign.activeCharacterId !== undefined) {
    const mapped = charIds.get(campaign.activeCharacterId);
    if (mapped) campaign.activeCharacterId = mapped;
    else delete campaign.activeCharacterId;
  }
  return {
    ...backup,
    campaign,
    characters,
    sessionNotes: backup.sessionNotes.map((n) => ({ ...n, id: newId(), campaignId })),
    journal: backup.journal.map((j) => ({ ...j, id: newId(), campaignId })),
  };
}

/**
 * Restores a validated backup in a single transaction (Requirements 15.3, 15.5).
 * REPLACE overwrites the campaign with the same id; COPY stores it under fresh ids.
 * When no campaign with the same id exists, both strategies store the backup as-is.
 * Any failure rolls back, leaving the store untouched.
 */
export async function importBackup(
  db: LocalStore,
  backup: LocalBackup,
  strategy: ImportStrategy,
  newId: () => string = () => crypto.randomUUID(),
): Promise<Result<ImportOutcome, StorageError>> {
  try {
    const outcome = await db.transaction('rw', [db.campaigns, db.characters, db.sessionNotes, db.journal], async () => {
      const hadConflict = (await db.campaigns.get(backup.campaign.id)) !== undefined;
      const data = hadConflict && strategy === 'COPY' ? remapForCopy(backup, newId) : backup;
      const id = data.campaign.id;
      if (hadConflict && strategy === 'REPLACE') {
        await db.characters.where('campaignId').equals(id).delete();
        await db.sessionNotes.where('campaignId').equals(id).delete();
        await db.journal.where('campaignId').equals(id).delete();
      }
      await db.campaigns.put(data.campaign);
      await db.characters.bulkPut(data.characters);
      await db.sessionNotes.bulkPut(data.sessionNotes);
      await db.journal.bulkPut(data.journal);
      return { campaignId: id, hadConflict };
    });
    return ok(outcome);
  } catch (e) {
    return err(toStorageError(e));
  }
}
