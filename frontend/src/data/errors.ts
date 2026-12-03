import { err, ok, type Result } from '../types';

export type StorageErrorCode = 'QUOTA_EXCEEDED' | 'UNKNOWN';

/** Application-level storage error; raw IndexedDB/Dexie errors never escape the data layer. */
export interface StorageError {
  code: StorageErrorCode;
  message: string;
  /** True when the UI should inform the player and offer a LocalBackup export (Requirement 15.7). */
  offerBackup: boolean;
}

function errorNames(e: unknown): string[] {
  const names: string[] = [];
  let cur: unknown = e;
  for (let depth = 0; cur && depth < 4; depth++) {
    const obj = cur as { name?: unknown; inner?: unknown };
    if (typeof obj.name === 'string') names.push(obj.name);
    cur = obj.inner;
  }
  return names;
}

export function isQuotaExceeded(e: unknown): boolean {
  return errorNames(e).includes('QuotaExceededError');
}

export function toStorageError(e: unknown): StorageError {
  if (isQuotaExceeded(e)) {
    return {
      code: 'QUOTA_EXCEEDED',
      message: 'Local storage quota reached. Existing data was kept; export a backup.',
      offerBackup: true,
    };
  }
  const message = e instanceof Error ? e.message : String(e);
  return { code: 'UNKNOWN', message, offerBackup: false };
}

/** Runs a storage operation and converts any thrown error into a Result. */
export async function guard<T>(op: () => Promise<T>): Promise<Result<T, StorageError>> {
  try {
    return ok(await op());
  } catch (e) {
    return err(toStorageError(e));
  }
}
