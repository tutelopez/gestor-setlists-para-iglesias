import { Bytes, doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import { deleteDoc, setDoc } from './firestoreWrites';
import type { NewSheetPage } from './sheetPages';

/**
 * Each page is a document of `songSheets`, apart from the song: the repertoire is downloaded whole
 * on every device, and these weigh a hundred times more. A page never changes, so a device asks
 * for it once and then opens its own copy, with or without a connection.
 */
const DATABASE = 'ipc-hojas';
const PAGES = 'pages';

function openLocal(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(PAGES);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withLocal<T>(
  mode: IDBTransactionMode,
  action: (pages: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const local = await openLocal();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = local.transaction(PAGES, mode);
      const request = action(transaction.objectStore(PAGES));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    local.close();
  }
}

const readLocal = (id: string) =>
  withLocal<Uint8Array | undefined>('readonly', (pages) => pages.get(id)).catch(() => undefined);

/** Without room on the device the page is still seen, only not kept. */
const keepLocal = (id: string, image: Uint8Array) =>
  withLocal('readwrite', (pages) => pages.put(image, id)).catch((err) =>
    console.warn('No se pudo guardar la hoja en el dispositivo:', err)
  );

async function download(id: string): Promise<Uint8Array | null> {
  if (!db) return null;
  const snap = await getDoc(doc(db, 'songSheets', id));
  if (!snap.exists()) return null;
  const image = (snap.data().image as Bytes).toUint8Array();
  await keepLocal(id, image);
  return image;
}

/** Null when the page no longer exists. It fails when it is not here and there is no connection. */
export async function readPage(id: string): Promise<Uint8Array | null> {
  return (await readLocal(id)) ?? download(id);
}

/** Downloads the pages that are not on the device yet, one at a time. */
export async function keepPages(ids: string[], stopped: () => boolean) {
  const have = new Set(
    await withLocal('readonly', (pages) => pages.getAllKeys()).catch(() => ids as IDBValidKey[])
  );
  for (const id of ids) {
    if (stopped()) return;
    if (!have.has(id)) await download(id);
  }
}

export async function savePage(page: NewSheetPage, songId: string, uid: string) {
  await keepLocal(page.id, page.image);
  if (!db) return;
  await setDoc(doc(db, 'songSheets', page.id), {
    id: page.id,
    songId,
    image: Bytes.fromUint8Array(page.image),
    createdBy: uid,
    createdAt: new Date().toISOString(),
  });
}

export async function deletePage(id: string) {
  await withLocal('readwrite', (pages) => pages.delete(id)).catch(() => {});
  if (db) await deleteDoc(doc(db, 'songSheets', id));
}

/** When the session ends, nothing of the church stays on the device. */
export const forgetPages = () =>
  withLocal('readwrite', (pages) => pages.clear()).catch(() => {});
