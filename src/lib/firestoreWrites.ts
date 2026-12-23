import * as firestore from 'firebase/firestore';

/**
 * Firestore only resolves a write when the server confirms it, so without a connection
 * `await setDoc(...)` never ends and the screen stays on "Guardando...". The write is
 * already on the device and is sent later, so these versions stop waiting while offline.
 */
let offline = false;
let onServerSilent: (silent: boolean) => void = () => {};
const waiting = new Set<() => void>();

export function setWritesOffline(value: boolean) {
  offline = value;
  if (!value) return;
  waiting.forEach((release) => release());
  waiting.clear();
}

/**
 * Firestore can take a minute to notice that the server is gone. A write with no answer
 * tells sooner: `silent` is true while one is overdue, and false once it is answered.
 */
export function onWriteOverdue(listener: (silent: boolean) => void) {
  onServerSilent = listener;
}

const WRITE_OVERDUE_MS = 5000;

export async function untilSavedOrOffline(write: Promise<void>): Promise<void> {
  let queued = offline;
  let release: () => void = () => {};
  const wentOffline = new Promise<void>((resolve) => {
    release = () => {
      queued = true;
      resolve();
    };
    if (offline) resolve();
    else waiting.add(release);
  });
  let overdue = false;
  const timer = setTimeout(() => {
    overdue = true;
    onServerSilent(true);
  }, WRITE_OVERDUE_MS);
  const answered = () => {
    clearTimeout(timer);
    if (overdue) onServerSilent(false);
  };
  write.then(answered, answered);
  // Nobody is waiting any more if the server rejects it after reconnecting
  write.catch((err: unknown) => {
    if (queued) console.warn('Un cambio hecho sin conexión fue rechazado:', err);
  });
  try {
    await Promise.race([write, wentOffline]);
  } finally {
    waiting.delete(release);
  }
}

export const setDoc = ((...args: Parameters<typeof firestore.setDoc>) =>
  untilSavedOrOffline(firestore.setDoc(...args))) as typeof firestore.setDoc;

export const updateDoc = ((...args: Parameters<typeof firestore.updateDoc>) =>
  untilSavedOrOffline(firestore.updateDoc(...args))) as typeof firestore.updateDoc;

export const deleteDoc = ((...args: Parameters<typeof firestore.deleteDoc>) =>
  untilSavedOrOffline(firestore.deleteDoc(...args))) as typeof firestore.deleteDoc;
