import type { LiveSession } from '../types';

/**
 * A live session with no song or key change for this long was left on by mistake
 * (e.g. the leader closed the app after the service without stopping it).
 */
export const LIVE_SESSION_MAX_IDLE_MS = 4 * 60 * 60 * 1000;

/** Milliseconds until the session expires; 0 when it is stopped or already expired. */
export function liveSessionRemainingMs(session: LiveSession | null, now: number): number {
  if (!session?.active) return 0;
  const updatedAt = Date.parse(session.updatedAt);
  if (Number.isNaN(updatedAt)) return 0;
  return Math.max(0, updatedAt + LIVE_SESSION_MAX_IDLE_MS - now);
}
