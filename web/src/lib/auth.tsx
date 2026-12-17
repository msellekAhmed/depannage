'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, session, SessionUser } from './api';

interface AuthCtx {
  user: SessionUser | null;
  ready: boolean;
  setSession: (s: { accessToken: string; refreshToken: string; user: SessionUser }) => void;
  logout: () => Promise<void>;
  has: (...roles: string[]) => boolean;
}

const Ctx = createContext<AuthCtx>({ user: null, ready: false, setSession: () => undefined, logout: async () => undefined, has: () => false });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => setUser(session.get()?.user ?? null);
    sync();
    setReady(true);
    window.addEventListener('dep-session', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('dep-session', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const logout = useCallback(async () => {
    const s = session.get();
    if (s) await api('/auth/logout', { body: { refreshToken: s.refreshToken } }).catch(() => undefined);
    session.clear();
  }, []);

  return (
    <Ctx.Provider value={{ user, ready, setSession: session.set, logout, has: (...r) => !!user?.roles.some((x) => r.includes(x)) }}>{children}</Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);

export function homeFor(u: SessionUser) {
  if (u.roles.includes('ADMIN') || u.roles.includes('SUPPORT')) return '/admin';
  if (u.roles.includes('PROVIDER') || u.roles.includes('COMPANY_ADMIN')) return '/pro';
  return '/compte';
}
