import type { DiagnosticLogger } from './diagnostics';

export type PersistenceStatus = 'granted' | 'denied' | 'unsupported';

/**
 * Requests persistent storage at startup (Requirement 15.8). Denial or failure is
 * tolerated: the app keeps working with best-effort storage.
 */
export async function requestPersistentStorage(
  logger?: DiagnosticLogger,
  storage: Pick<StorageManager, 'persist'> | undefined = typeof navigator === 'undefined' ? undefined : navigator.storage,
): Promise<PersistenceStatus> {
  if (!storage || typeof storage.persist !== 'function') return 'unsupported';
  try {
    const granted = await storage.persist();
    if (!granted) await logger?.info('Persistent storage denied by the browser');
    return granted ? 'granted' : 'denied';
  } catch (e) {
    await logger?.warn('Persistent storage request failed', e);
    return 'denied';
  }
}
