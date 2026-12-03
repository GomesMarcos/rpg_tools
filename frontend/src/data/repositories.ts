import type { Campaign, Character, JournalEntry, Result, SessionNote } from '../types';
import type { LocalStore } from './db';
import { guard, type StorageError } from './errors';

type R<T> = Promise<Result<T, StorageError>>;

export class CampaignRepository {
  constructor(private readonly db: LocalStore) {}
  get(id: string): R<Campaign | undefined> {
    return guard(() => this.db.campaigns.get(id));
  }
  list(): R<Campaign[]> {
    return guard(() => this.db.campaigns.orderBy('updatedAt').reverse().toArray());
  }
  put(campaign: Campaign): R<void> {
    return guard(async () => void (await this.db.campaigns.put(campaign)));
  }
  /** Deletes the campaign and everything that belongs to it, atomically. */
  delete(id: string): R<void> {
    return guard(() =>
      this.db.transaction('rw', [this.db.campaigns, this.db.characters, this.db.sessionNotes, this.db.journal], async () => {
        await this.db.characters.where('campaignId').equals(id).delete();
        await this.db.sessionNotes.where('campaignId').equals(id).delete();
        await this.db.journal.where('campaignId').equals(id).delete();
        await this.db.campaigns.delete(id);
      }),
    );
  }
}

export class CharacterRepository {
  constructor(private readonly db: LocalStore) {}
  get(id: string): R<Character | undefined> {
    return guard(() => this.db.characters.get(id));
  }
  listByCampaign(campaignId: string): R<Character[]> {
    return guard(() => this.db.characters.where('campaignId').equals(campaignId).toArray());
  }
  put(character: Character): R<void> {
    return guard(async () => void (await this.db.characters.put(character)));
  }
  delete(id: string): R<void> {
    return guard(() => this.db.characters.delete(id));
  }
}

export class SessionNoteRepository {
  constructor(private readonly db: LocalStore) {}
  /** Append-only: edits are stored as new entries with new ids. */
  append(note: SessionNote): R<void> {
    return guard(async () => void (await this.db.sessionNotes.add(note)));
  }
  listByCampaign(campaignId: string): R<SessionNote[]> {
    return guard(() => this.db.sessionNotes.where('campaignId').equals(campaignId).sortBy('createdAt'));
  }
}

export class JournalRepository {
  constructor(private readonly db: LocalStore) {}
  append(entry: JournalEntry): R<void> {
    return guard(async () => void (await this.db.journal.add(entry)));
  }
  /** Chronological order by createdAt. */
  listByCampaign(campaignId: string): R<JournalEntry[]> {
    return guard(() =>
      this.db.journal.where('[campaignId+createdAt]').between([campaignId, ''], [campaignId, '\uffff']).toArray(),
    );
  }
}

export class MetaRepository {
  constructor(private readonly db: LocalStore) {}
  get<T = unknown>(key: string): R<T | undefined> {
    return guard(async () => (await this.db.meta.get(key))?.value as T | undefined);
  }
  set(key: string, value: unknown): R<void> {
    return guard(async () => void (await this.db.meta.put({ key, value })));
  }
  delete(key: string): R<void> {
    return guard(() => this.db.meta.delete(key));
  }
}
