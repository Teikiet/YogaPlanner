/**
 * Small IndexedDB wrapper used for custom poses and saved sequences.
 * Everything stays in the browser; nothing is uploaded anywhere.
 */

const DB_NAME = 'yoga-planner';
const DB_VERSION = 1;

export const STORE_CUSTOM_POSES = 'customPoses';
export const STORE_SEQUENCES = 'sequences';
export const CURRENT_SEQUENCE_ID = 'current';

let dbPromise = null;

/** Unique id with a readable prefix. */
export function uid(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

function openDatabase() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser does not support IndexedDB, so your work cannot be saved.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CUSTOM_POSES)) {
        db.createObjectStore(STORE_CUSTOM_POSES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SEQUENCES)) {
        db.createObjectStore(STORE_SEQUENCES, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open local storage.'));
  });

  return dbPromise;
}

function runTransaction(storeName, mode, action) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, mode);
        const store = transaction.objectStore(storeName);
        let result;

        try {
          result = action(store);
        } catch (error) {
          reject(error);
          return;
        }

        transaction.oncomplete = () => resolve(result);
        transaction.onerror = () => reject(transaction.error || new Error('Local storage request failed.'));
        transaction.onabort = () => reject(transaction.error || new Error('Local storage request was aborted.'));
      })
  );
}

export function getAll(storeName) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readonly');
        const request = transaction.objectStore(storeName).getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      })
  );
}

export async function get(storeName, key) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readonly');
        const request = transaction.objectStore(storeName).get(key);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      })
  );
}

export function put(storeName, value) {
  return runTransaction(storeName, 'readwrite', (store) => {
    store.put(value);
  });
}

export function remove(storeName, key) {
  return runTransaction(storeName, 'readwrite', (store) => {
    store.delete(key);
  });
}
