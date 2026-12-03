import type {
  Campaign,
  Character,
  JournalEntry,
  JournalEntryType,
  OutboxEntry,
  SessionNote,
  AttributeModifier,
} from '../types';
import type {
  CampaignDetailWire,
  CampaignWire,
  CharacterWire,
  JournalEntryWire,
  OutboxEntryIn,
  SessionNoteWire,
} from './api';

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (typeof v === 'object' && v !== null ? (v as Rec) : {});

/** Local payload (camelCase) -> server payload (snake_case) for each entity type. */
export function toWirePayload(entry: OutboxEntry): Record<string, unknown> | null {
  if (entry.payload === undefined || entry.payload === null) return null;
  const p = rec(entry.payload);
  switch (entry.entityType) {
    case 'campaign':
      return { name: p.name };
    case 'character':
      return {
        name: p.name,
        armor_class: p.armorClass,
        saving_throw: p.savingThrow,
        character_class: p.characterClass,
        hp: p.hp,
        weapon: p.weapon,
        physical: p.physical,
        mental: p.mental,
        ability: p.ability,
        spells: p.spells ?? [],
      };
    case 'session_note':
      return { text: p.text };
    case 'journal_entry':
      return { entry_type: p.type, payload: p.payload };
  }
}

export function toWireEntry(entry: OutboxEntry): OutboxEntryIn {
  return {
    op_id: entry.opId,
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    operation: entry.operation,
    payload: toWirePayload(entry),
    base_version: entry.baseVersion ?? null,
    client_created_at: entry.clientCreatedAt,
  };
}

export const campaignFromWire = (w: CampaignWire, existing?: Campaign): Campaign => {
  const c: Campaign = {
    id: w.id,
    name: w.name,
    createdAt: w.created_at,
    updatedAt: w.updated_at,
    version: w.version,
  };
  if (existing?.activeCharacterId !== undefined) c.activeCharacterId = existing.activeCharacterId;
  return c;
};

export const characterFromWire = (w: CharacterWire, campaignId: string): Character => ({
  id: w.id,
  campaignId,
  name: w.name,
  armorClass: w.armor_class,
  savingThrow: w.saving_throw,
  characterClass: w.character_class,
  hp: w.hp,
  weapon: w.weapon,
  physical: w.physical as AttributeModifier,
  mental: w.mental as AttributeModifier,
  ability: w.ability,
  spells: w.spells.map(String),
  version: w.version,
  updatedAt: w.updated_at,
});

export const sessionNoteFromWire = (w: SessionNoteWire, campaignId: string): SessionNote => ({
  id: w.id,
  campaignId,
  text: w.text,
  createdAt: w.created_at,
});

export const journalEntryFromWire = (w: JournalEntryWire, campaignId: string): JournalEntry => ({
  id: w.id,
  campaignId,
  type: w.entry_type as JournalEntryType,
  payload: w.payload,
  createdAt: w.created_at,
});

export interface CampaignSnapshot {
  campaign: Campaign;
  characters: Character[];
  sessionNotes: SessionNote[];
  journal: JournalEntry[];
}

export function snapshotFromWire(w: CampaignDetailWire, existing?: Campaign): CampaignSnapshot {
  return {
    campaign: campaignFromWire(w, existing),
    characters: w.characters.map((c) => characterFromWire(c, w.id)),
    sessionNotes: w.notes.map((n) => sessionNoteFromWire(n, w.id)),
    journal: w.journal.map((j) => journalEntryFromWire(j, w.id)),
  };
}
