/*
  The work in progress is kept on the phone (IndexedDB), so a reload, a
  phone call or a switched app doesn't lose the photos and notes. One draft
  at a time; it's deleted after a successful submit or "Cancel".
*/

const DB = 'hue-assistant';
const STORE = 'draft';
const KEY = 'current';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined; // private mode or storage blocked: the page still works, just without a saved draft
  }
}

export const loadDraft = <T>() => run<T>('readonly', (s) => s.get(KEY) as IDBRequest<T>);
export const saveDraft = (draft: unknown) => run('readwrite', (s) => s.put(draft, KEY));
export const clearDraft = () => run('readwrite', (s) => s.delete(KEY));
