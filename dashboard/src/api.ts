// Client for the monitor backend. Auth: the login page obtains a session token (POST /api/auth/login)
// which is kept in sessionStorage (cleared when the tab closes) and sent as "Authorization: Bearer".

export type Row = Record<string, unknown>;

export interface Filters {
  from?: string;
  to?: string;
  processor?: string;
  scheme?: string;
  channel?: string;
  merchant?: string;
  txnStatus?: string;
  accountingStatus?: string;
  ttCode?: string;
  fileType?: string;
  q?: string;
  settlementStatus?: string;
  paymentReleaseStatus?: string;
}

export interface Session { token: string; username: string; roles: string[] }

const KEY = 'monitor.session';

export function loadSession(): Session | null {
  try {
    const s = sessionStorage.getItem(KEY);
    return s ? (JSON.parse(s) as Session) : null;
  } catch {
    return null;
  }
}

function saveSession(s: Session | null) {
  try {
    if (s) sessionStorage.setItem(KEY, JSON.stringify(s));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: session lives in memory only */
  }
}

let current: Session | null = loadSession();
const listeners = new Set<(s: Session | null) => void>();

export function onSessionChange(fn: (s: Session | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function setSession(s: Session | null) {
  current = s;
  saveSession(s);
  listeners.forEach((l) => l(s));
}

export function session(): Session | null {
  return current;
}

export class AuthError extends Error {}

export async function login(username: string, password: string): Promise<Session> {
  const r = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new AuthError(body.error ?? `Sign-in failed (${r.status})`);
  const s: Session = { token: body.token, username: body.username, roles: body.roles ?? [] };
  setSession(s);
  return s;
}

export async function logout(): Promise<void> {
  const s = current;
  setSession(null);
  if (s) await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${s.token}` } }).catch(() => undefined);
}

export function hasRole(...roles: string[]): boolean {
  return !!current && current.roles.some((r) => roles.includes(r));
}

export function qs(params: Record<string, string | number | boolean | undefined>): string {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '' && v !== null) p.set(k, String(v));
  });
  const s = p.toString();
  return s ? `?${s}` : '';
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (current) headers.set('Authorization', `Bearer ${current.token}`);
  const r = await fetch(`/api${path}`, { ...init, headers });
  if (r.status === 401) {
    setSession(null); // expired or revoked: the app shows the login page
    throw new AuthError('Your session has ended. Please sign in again.');
  }
  return r;
}

export async function get<T>(path: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
  const r = await call(`${path}${qs(params)}`);
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.json() as Promise<T>;
}

export async function post<T>(path: string, body: unknown = {}): Promise<T> {
  const r = await call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.json() as Promise<T>;
}

/** Downloads an export with the session token (a plain link cannot carry it). */
export async function download(list: string, format: 'csv' | 'xlsx', params: Record<string, string | undefined>): Promise<void> {
  const r = await call(`/export/${list}${qs({ ...params, format })}`);
  if (!r.ok) throw new Error(`Export failed (${r.status})`);
  const blob = await r.blob();
  const cd = r.headers.get('Content-Disposition') ?? '';
  const name = /filename="([^"]+)"/.exec(cd)?.[1] ?? `${list}.${format}`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export interface Kpi {
  key: string;
  label: string;
  value: unknown;
  available: boolean;
  reason?: string;
  lastSuccessAt?: string;
  drill?: string;
  sources: { dataset: string; endpoint?: string; screen?: string; available: boolean; error?: string; lastSuccessAt?: string }[];
}

export interface Meta {
  today: string;
  defaultFrom: string;
  running: boolean;
  processors: { code: string; displayName: string; active: boolean }[];
  channels: string[];
  fileCategories: string[];
  rules: { id: string; name: string; category: string }[];
  datasets: Row[];
  labelMismatches: { uiLabel: string; apiField: string }[];
}
