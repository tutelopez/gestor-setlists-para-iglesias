import { disableNetwork, enableNetwork, type Firestore } from 'firebase/firestore';

/** Starts the connection again. Listeners go on from where they were. */
export async function reconnect(db: Firestore): Promise<void> {
  try {
    await disableNetwork(db);
  } finally {
    await enableNetwork(db);
  }
}

const AWAY_MS = 5000;

/**
 * With the app in the background the device can cut the connection without telling Firestore,
 * which then waits for changes that never arrive. Returns a function that stops watching.
 */
export function reconnectOnReturn(db: Firestore): () => void {
  let leftAt: number | null = null;
  const onChange = () => {
    if (document.visibilityState === 'hidden') {
      leftAt = Date.now();
      return;
    }
    const wasAway = leftAt !== null && Date.now() - leftAt >= AWAY_MS;
    leftAt = null;
    if (wasAway) reconnect(db).catch(() => {});
  };
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}
