const CLOCK_URL = 'https://ipc-setlists-iglesia.netlify.app/.netlify/functions/clock';
const SAMPLES = 6;
const TIMEOUT_MS = 4000;
/** A slower answer says less about the time than the device's own clock */
const MAX_TRIP_MS = 800;
const AGAIN_MS = 5 * 60_000;
const RETRY_MS = 15_000;

export interface ClockSample {
  sentAt: number;
  receivedAt: number;
  serverTime: number;
}

/**
 * How far ahead of this device the server is. The answer that took the least is the one that
 * leaves the least doubt about when, between sending and receiving, the server read its clock.
 */
export function offsetFrom(samples: ClockSample[]): number | null {
  let best: ClockSample | undefined;
  for (const s of samples) {
    if (!best || s.receivedAt - s.sentAt < best.receivedAt - best.sentAt) best = s;
  }
  if (!best || best.receivedAt - best.sentAt > MAX_TRIP_MS) return null;
  return best.serverTime - (best.sentAt + best.receivedAt) / 2;
}

/**
 * Beats fall on the multiples of the interval, counted from the same moment for everyone. So two
 * devices with the same time and BPM beat together, whenever each one opened the song.
 */
export function msToNextBeat(now: number, intervalMs: number, justBeat: boolean): number {
  const wait = intervalMs - (now % intervalMs);
  // A timer that fires a moment early, or a small correction of the clock, must not beat twice
  return justBeat && wait < intervalMs / 2 ? wait + intervalMs : wait;
}

let offset = 0;

/** The time that the devices share. Without internet it is the device's own. */
export function sharedNow(): number {
  return Date.now() + offset;
}

async function readSample(): Promise<ClockSample> {
  const sentAt = Date.now();
  const res = await fetch(CLOCK_URL, {
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const receivedAt = Date.now();
  const serverTime = Number(await res.text());
  if (!res.ok || !(serverTime > 0)) throw new Error('No time in the answer');
  return { sentAt, receivedAt, serverTime };
}

/** Keeps the shared time right while the team plays. Returns a function that stops it. */
export function keepSharedClock(): () => void {
  let stopped = false;
  let running = false;
  let timer: number | undefined;

  const sync = async () => {
    if (running || stopped || document.visibilityState === 'hidden') return;
    running = true;
    window.clearTimeout(timer);
    const samples: ClockSample[] = [];
    try {
      // One at a time: together they would delay each other
      for (let i = 0; i < SAMPLES && !stopped; i++) samples.push(await readSample());
    } catch {
      // Offline or slow: what arrived may be enough
    }
    running = false;
    if (stopped) return;
    const measured = offsetFrom(samples);
    if (measured !== null) offset = measured;
    timer = window.setTimeout(sync, measured === null ? RETRY_MS : AGAIN_MS);
  };
  const onReturn = () => void sync();

  document.addEventListener('visibilitychange', onReturn);
  window.addEventListener('online', onReturn);
  void sync();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', onReturn);
    window.removeEventListener('online', onReturn);
  };
}
