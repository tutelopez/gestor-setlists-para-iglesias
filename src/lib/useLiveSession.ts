import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import type { LiveSession } from '../types';
import { auth, db } from './firebase';
import { isDirecting, liveSessionRemainingMs } from './live';
import { liveSessionFromRest, startLiveCheck } from './liveCheck';
import { reconnect } from './reconnect';

/** One live session as it changes, or null. Without Firebase it is shared between tabs. */
export function useLiveSession(
  id: string | null,
  uid: string | null
): [LiveSession | null, (session: LiveSession | null) => void] {
  const [stored, setSession] = useState<LiveSession | null>(null);
  const heardRef = useRef<LiveSession | null>(null);
  const [expiredAt, setExpiredAt] = useState<string | null>(null);
  // A session nobody stopped expires on its own, so it never lingers until the next service
  const session =
    stored &&
    (stored.updatedAt === expiredAt ||
      (stored.active && liveSessionRemainingMs(stored, Date.now()) === 0))
      ? null
      : stored;

  useEffect(() => {
    setSession(null);
    if (!id) return;
    if (!db) {
      const key = `ipc_live_session_${id}`;
      const load = () => {
        try {
          const raw = localStorage.getItem(key);
          setSession(raw ? (JSON.parse(raw) as LiveSession) : null);
        } catch {
          setSession(null);
        }
      };
      load();
      const onStorage = (e: StorageEvent) => {
        if (e.key === key) load();
      };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    }
    if (!uid) return;
    heardRef.current = null;
    return onSnapshot(
      doc(db, 'liveSessions', id),
      (snap) => {
        const next = snap.exists() ? (snap.data() as LiveSession) : null;
        heardRef.current = next;
        setSession(next);
      },
      (err) => console.warn('LiveSession listener:', err.message)
    );
  }, [id, uid]);

  const someoneElseDirects = Boolean(session?.active) && !isDirecting(session, uid || undefined);
  useEffect(() => {
    const database = db;
    if (!someoneElseDirects || !database || !id) return;
    return startLiveCheck({
      read: async () => {
        const token = await auth?.currentUser?.getIdToken();
        if (!token) return null;
        const res = await fetch(
          `https://firestore.googleapis.com/v1/projects/${database.app.options.projectId}/databases/(default)/documents/liveSessions/${encodeURIComponent(id)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
            signal: AbortSignal.timeout(8000),
          }
        );
        return res.ok ? liveSessionFromRest((await res.json()).fields) : null;
      },
      fromListener: () => heardRef.current,
      onNewer: setSession,
      onListenerStuck: () => void reconnect(database).catch(() => {}),
    });
  }, [someoneElseDirects, id]);

  // Re-render when the session expires while the app stays open
  useEffect(() => {
    const remaining = liveSessionRemainingMs(stored, Date.now());
    if (!stored || remaining === 0) return;
    const timer = window.setTimeout(() => setExpiredAt(stored.updatedAt), remaining);
    return () => window.clearTimeout(timer);
  }, [stored]);

  return [session, setSession];
}
