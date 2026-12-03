import type { LocalStore, DiagnosticEntry, DiagnosticLevel } from './db';
import { guard, type StorageError } from './errors';
import type { Result } from '../types';

/**
 * Local diagnostic log (Requirement 17.9). Entries are stored in IndexedDB only;
 * this module never performs any network call.
 */
export class DiagnosticLogger {
  constructor(
    private readonly db: LocalStore,
    private readonly now: () => Date = () => new Date(),
    private readonly maxEntries = 500,
  ) {}

  log(level: DiagnosticLevel, message: string, context?: unknown): Promise<Result<void, StorageError>> {
    return guard(async () => {
      await this.db.diagnostics.add({ level, message, context: safeContext(context), createdAt: this.now().toISOString() });
      const count = await this.db.diagnostics.count();
      if (count > this.maxEntries) {
        const oldest = await this.db.diagnostics.orderBy('id').limit(count - this.maxEntries).primaryKeys();
        await this.db.diagnostics.bulkDelete(oldest);
      }
    });
  }

  info(message: string, context?: unknown) {
    return this.log('info', message, context);
  }
  warn(message: string, context?: unknown) {
    return this.log('warn', message, context);
  }
  error(message: string, context?: unknown) {
    return this.log('error', message, context);
  }

  list(): Promise<Result<DiagnosticEntry[], StorageError>> {
    return guard(() => this.db.diagnostics.orderBy('id').toArray());
  }

  clear(): Promise<Result<void, StorageError>> {
    return guard(() => this.db.diagnostics.clear());
  }
}

/** Converts Error instances and other non-cloneable values into storable data. */
function safeContext(context: unknown): unknown {
  if (context instanceof Error) return { name: context.name, message: context.message, stack: context.stack };
  if (context === undefined) return undefined;
  try {
    return structuredClone(context);
  } catch {
    return String(context);
  }
}
