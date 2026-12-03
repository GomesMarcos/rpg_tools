import { err, ok, type Result } from '../types';

/**
 * Typed client for the Django Ninja API (Design §3.1). Wire format is snake_case; the
 * mappers in `sync-mappers.ts` translate to and from the local camelCase types.
 * The session is cookie based (`django_auth`), so mutating requests carry the CSRF token.
 * Network calls are never made while offline, and authenticated endpoints are never
 * called while the user is not logged in (Requirement 15.13).
 */

export type ApiErrorCode = 'OFFLINE' | 'NOT_AUTHENTICATED' | 'NETWORK' | 'HTTP';

export interface ApiError {
  code: ApiErrorCode;
  /** HTTP status when `code` is `HTTP`. */
  status?: number;
  message: string;
}

export type ApiResult<T> = Result<T, ApiError>;

// --- Wire types (mirror backend/sync/schemas.py and backend/accounts/api.py) ---

export interface UserOut {
  id: number;
  username: string;
}
export interface RegisterIn {
  username: string;
  password: string;
  email?: string;
}
export interface LoginIn {
  username: string;
  password: string;
}

export type WireOpType = 'UPSERT' | 'APPEND' | 'DELETE';
export type WireEntityType = 'character' | 'campaign' | 'session_note' | 'journal_entry';
export type WireSyncStatus = 'APPLIED' | 'ALREADY_PROCESSED' | 'CONFLICT' | 'REJECTED';

export interface OutboxEntryIn {
  op_id: string;
  entity_type: WireEntityType;
  entity_id: string;
  operation: WireOpType;
  payload: Record<string, unknown> | null;
  base_version: number | null;
  client_created_at: string;
}
export interface SyncRequest {
  campaign_id: string;
  entries: OutboxEntryIn[];
}
export interface SyncEntryResult {
  op_id: string;
  status: WireSyncStatus;
  server_version?: number | null;
  server_payload?: Record<string, unknown> | null;
  reason?: string | null;
}
export interface SyncResponse {
  results: SyncEntryResult[];
  server_time: string;
}

export interface CampaignWire {
  id: string;
  name: string;
  version: number;
  created_at: string;
  updated_at: string;
}
export interface CharacterWire {
  id: string;
  name: string;
  armor_class: number;
  saving_throw: number;
  character_class: string;
  hp: number;
  weapon: string;
  physical: number;
  mental: number;
  ability: string;
  spells: unknown[];
  version: number;
  updated_at: string;
}
export interface SessionNoteWire {
  id: string;
  text: string;
  created_at: string;
}
export interface JournalEntryWire {
  id: string;
  entry_type: string;
  payload: unknown;
  created_at: string;
}
export interface CampaignDetailWire extends CampaignWire {
  characters: CharacterWire[];
  notes: SessionNoteWire[];
  journal: JournalEntryWire[];
}

export type PlanType = 'FREE' | 'SUPPORTER';
export interface SubscriptionWire {
  plan: PlanType;
  expansion_pack_ids: string[];
}

// --- Client ---

export interface ApiClientOptions {
  /** Defaults to `/api`. */
  baseUrl?: string;
  fetch?: typeof fetch;
  isOnline?: () => boolean;
  /** Returns the CSRF token for mutating requests. Defaults to the `csrftoken` cookie. */
  getCsrfToken?: () => string | undefined;
}

function csrfFromCookie(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = /(?:^|;\s*)csrftoken=([^;]+)/.exec(document.cookie);
  return match ? decodeURIComponent(match[1]!) : undefined;
}

function detailMessage(body: unknown, fallback: string): string {
  if (typeof body === 'object' && body !== null && 'detail' in body) {
    const d = (body as { detail: unknown }).detail;
    if (typeof d === 'string') return d;
    if (Array.isArray(d)) {
      return d
        .map((x) => (typeof x === 'object' && x && 'msg' in x ? String((x as { msg: unknown }).msg) : String(x)))
        .join('; ');
    }
  }
  return fallback;
}

export class ApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly online: () => boolean;
  private readonly csrf: () => string | undefined;
  private authenticated = false;
  private user: UserOut | null = null;

  constructor(options: ApiClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? '/api').replace(/\/+$/, '');
    this.fetchImpl = options.fetch ?? ((...args) => globalThis.fetch(...args));
    this.online = options.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine));
    this.csrf = options.getCsrfToken ?? csrfFromCookie;
  }

  isAuthenticated(): boolean {
    return this.authenticated;
  }
  isOnline(): boolean {
    return this.online();
  }
  currentUser(): UserOut | null {
    return this.user;
  }
  /** Restores a known session (e.g. on startup) without a network call. */
  setSession(user: UserOut | null): void {
    this.user = user;
    this.authenticated = user !== null;
  }
  /** Local sign-out. The backend has no logout endpoint, so this only clears client state. */
  logout(): void {
    this.setSession(null);
  }

  // /auth/*
  async register(input: RegisterIn): Promise<ApiResult<UserOut>> {
    return this.startSession(await this.request<UserOut>('POST', '/auth/register', { auth: false, body: input }));
  }
  async login(input: LoginIn): Promise<ApiResult<UserOut>> {
    return this.startSession(await this.request<UserOut>('POST', '/auth/login', { auth: false, body: input }));
  }

  // /sync
  sync(request: SyncRequest): Promise<ApiResult<SyncResponse>> {
    return this.request<SyncResponse>('POST', '/sync', { auth: true, body: request });
  }

  // /campaigns
  listCampaigns(): Promise<ApiResult<CampaignWire[]>> {
    return this.request<CampaignWire[]>('GET', '/campaigns', { auth: true });
  }
  getCampaign(id: string): Promise<ApiResult<CampaignDetailWire>> {
    return this.request<CampaignDetailWire>('GET', `/campaigns/${encodeURIComponent(id)}`, { auth: true });
  }

  // /subscription
  getSubscription(): Promise<ApiResult<SubscriptionWire>> {
    return this.request<SubscriptionWire>('GET', '/subscription', { auth: true });
  }

  private startSession(result: ApiResult<UserOut>): ApiResult<UserOut> {
    if (result.ok) this.setSession(result.value);
    return result;
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    opts: { auth: boolean; body?: unknown },
  ): Promise<ApiResult<T>> {
    if (!this.online()) return err({ code: 'OFFLINE', message: 'Device is offline.' });
    if (opts.auth && !this.authenticated) return err({ code: 'NOT_AUTHENTICATED', message: 'Not logged in.' });

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') {
      const token = this.csrf();
      if (token) headers['X-CSRFToken'] = token;
    }

    let response: Response;
    try {
      const init: RequestInit = { method, headers, credentials: 'same-origin' };
      if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
      response = await this.fetchImpl(`${this.baseUrl}${path}`, init);
    } catch (e) {
      return err({ code: 'NETWORK', message: e instanceof Error ? e.message : String(e) });
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    if (!response.ok) {
      if (response.status === 401) this.setSession(null);
      return err({
        code: 'HTTP',
        status: response.status,
        message: detailMessage(body, `HTTP ${response.status}`),
      });
    }
    return ok(body as T);
  }
}
