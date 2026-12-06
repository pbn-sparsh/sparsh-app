// Tiny async key-value store on IndexedDB (survives reloads, works offline).
let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open('sparsh2027', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction('kv', mode);
        const r = fn(tx.objectStore('kv'));
        tx.oncomplete = () => resolve(r.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      })
  );
}

export const kvGet = <T>(key: string, fallback: T): Promise<T> =>
  run<T | undefined>('readonly', (s) => s.get(key)).then((v) => (v === undefined ? fallback : v));
export const kvSet = (key: string, value: unknown) => run('readwrite', (s) => s.put(value, key)).then(() => undefined);
export const kvDel = (key: string) => run('readwrite', (s) => s.delete(key)).then(() => undefined);

export async function requestPersistence() {
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* best effort */
  }
}
