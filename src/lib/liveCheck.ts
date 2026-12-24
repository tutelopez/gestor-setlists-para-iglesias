import type { LiveSession } from '../types';

type RestValue = {
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
};

export function liveSessionFromRest(fields: Record<string, RestValue>): LiveSession {
  const entries = Object.entries(fields).map(([key, v]) => [
    key,
    v.stringValue ??
      v.booleanValue ??
      (v.integerValue === undefined ? v.doubleValue : Number(v.integerValue)),
  ]);
  return Object.fromEntries(entries) as LiveSession;
}

export function isNewerSession(candidate: LiveSession, current: LiveSession | null): boolean {
  return !current || Date.parse(candidate.updatedAt) > Date.parse(current.updatedAt);
}

const FAST_EVERY_MS = 4000;
const FAST_FOR_MS = 60_000;
const SLOW_EVERY_MS = 20_000;
const LISTENER_GRACE_MS = 3000;

interface LiveCheckOptions {
  /** Reads the session with a request of its own, apart from the listener's connection. */
  read: () => Promise<LiveSession | null>;
  /** The last session that the listener delivered. */
  fromListener: () => LiveSession | null;
  onNewer: (session: LiveSession) => void;
  /** The listener is still behind some seconds after a newer session was read. */
  onListenerStuck: () => void;
}

/**
 * The listener's connection can stay open and silent for half a minute, mostly just after the
 * app comes back from the background. While someone follows the leader, this asks on the side:
 * often at first and after each return, and less often later. Returns a function that stops it.
 */
export function startLiveCheck(options: LiveCheckOptions): () => void {
  let stopped = false;
  let timer: number | undefined;
  let fastUntil = Date.now() + FAST_FOR_MS;

  const schedule = () => {
    window.clearTimeout(timer);
    if (stopped || document.visibilityState === 'hidden') return;
    timer = window.setTimeout(check, Date.now() < fastUntil ? FAST_EVERY_MS : SLOW_EVERY_MS);
  };

  const check = async () => {
    try {
      const session = await options.read();
      if (!stopped && session && isNewerSession(session, options.fromListener())) {
        options.onNewer(session);
        window.setTimeout(() => {
          if (stopped || !isNewerSession(session, options.fromListener())) return;
          fastUntil = Date.now() + FAST_FOR_MS;
          options.onListenerStuck();
          schedule();
        }, LISTENER_GRACE_MS);
      }
    } catch {
      // Offline: the next check tries again
    }
    schedule();
  };

  const onVisibility = () => {
    if (document.visibilityState === 'visible') fastUntil = Date.now() + FAST_FOR_MS;
    schedule();
  };

  document.addEventListener('visibilitychange', onVisibility);
  schedule();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
