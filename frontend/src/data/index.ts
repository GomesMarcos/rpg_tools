import { LocalStore } from './db';
import { DiagnosticLogger } from './diagnostics';
import {
  CampaignRepository,
  CharacterRepository,
  JournalRepository,
  MetaRepository,
  SessionNoteRepository,
} from './repositories';

export * from './db';
export * from './errors';
export * from './diagnostics';
export * from './repositories';
export * from './persistence';
export * from './outbox';

export function createRepositories(db: LocalStore) {
  return {
    campaigns: new CampaignRepository(db),
    characters: new CharacterRepository(db),
    sessionNotes: new SessionNoteRepository(db),
    journal: new JournalRepository(db),
    meta: new MetaRepository(db),
    diagnostics: new DiagnosticLogger(db),
  };
}
