'use client';
import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { API_URL, session } from './api';

let socket: Socket | null = null;

function getSocket(): Socket | null {
  const s = session.get();
  if (!s) return null;
  if (!socket) {
    socket = io(`${API_URL}/rt`, { auth: (cb) => cb({ token: session.get()?.accessToken }), transports: ['websocket'], reconnectionDelayMax: 10_000 });
  }
  return socket;
}

/**
 * Abonnement temps réel. À chaque (re)connexion on resynchronise via l'API REST (`onResync`),
 * car des événements ont pu être manqués pendant la coupure (§21.5).
 */
export function useRealtime(handlers: Record<string, (payload: any) => void>, opts: { requestId?: string; onResync?: () => void } = {}) {
  const ref = useRef(handlers);
  ref.current = handlers;
  const resync = useRef(opts.onResync);
  resync.current = opts.onResync;

  useEffect(() => {
    const s = getSocket();
    if (!s) return;
    const onConnect = () => {
      if (opts.requestId) s.emit('request:subscribe', { requestId: opts.requestId });
      resync.current?.();
    };
    const events = Object.keys(ref.current);
    const wrapped = events.map((e) => [e, (p: unknown) => ref.current[e]?.(p)] as const);
    wrapped.forEach(([e, fn]) => s.on(e, fn));
    s.on('connect', onConnect);
    if (s.connected) onConnect();
    return () => {
      wrapped.forEach(([e, fn]) => s.off(e, fn));
      s.off('connect', onConnect);
      if (opts.requestId) s.emit('request:unsubscribe', { requestId: opts.requestId });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.requestId]);
}

export function disconnectRealtime() {
  socket?.disconnect();
  socket = null;
}
