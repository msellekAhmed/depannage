import { t, tServer } from './i18n';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

type Tokens = { accessToken: string; refreshToken: string };
const KEY = 'dep.session';

export const session = {
  get(): (Tokens & { user: SessionUser }) | null {
    if (typeof window === 'undefined') return null;
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? 'null');
    } catch {
      return null;
    }
  },
  set(s: Tokens & { user: SessionUser }) {
    localStorage.setItem(KEY, JSON.stringify(s));
    window.dispatchEvent(new Event('dep-session'));
  },
  clear() {
    localStorage.removeItem(KEY);
    window.dispatchEvent(new Event('dep-session'));
  },
};

export interface SessionUser {
  id: string;
  firstName: string;
  lastName: string;
  roles: string[];
  isGuest: boolean;
  providerId?: string;
  companyId?: string;
  companyRole?: string;
}

let refreshing: Promise<boolean> | null = null;

async function refresh(): Promise<boolean> {
  const s = session.get();
  if (!s) return false;
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: s.refreshToken }) });
      if (!res.ok) {
        session.clear();
        return false;
      }
      session.set(await res.json());
      return true;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

/** Recharge la session (rôles à jour après un changement de profil). */
export const refreshSession = refresh;

/** Appel API : JSON, jeton Bearer, renouvellement transparent sur 401, erreurs normalisées { code, message }. */
export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; form?: FormData; raw?: boolean } = {}, retry = true): Promise<T> {
  const s = session.get();
  const headers: Record<string, string> = {};
  if (s) headers.authorization = `Bearer ${s.accessToken}`;
  // Pays choisi : numéros nationaux, recherche d'adresses
  if (typeof window !== 'undefined') headers['x-country'] = localStorage.getItem('dep.country') ?? 'FR';
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${API_URL}${path}`, {
    method: opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET'),
    headers,
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  if (res.status === 401 && retry && s && (await refresh())) return api<T>(path, opts, false);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const message = Array.isArray(err.message) ? err.message.map(tServer).join(' · ') : err.message != null ? tServer(err.message) : t('Erreur {status}', { status: res.status });
    throw new ApiError(res.status, err.code ?? 'HTTP_ERROR', message, err.details);
  }
  if (opts.raw) return (await res.blob()) as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Ouvre un fichier protégé (justificatif, photo) dans un nouvel onglet. */
export async function openFile(id: string) {
  const blob = await api<Blob>(`/files/${id}`, { raw: true });
  window.open(URL.createObjectURL(blob), '_blank', 'noopener');
}
