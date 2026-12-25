/** Persist unsent audio in IndexedDB until the server acknowledges it. */
function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('kissa-audio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('pending', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction(mode, operation) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('pending', mode);
    const request = operation(tx.objectStore('pending'));
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export function savePending(clip) {
  return transaction('readwrite', store => store.put(clip));
}
export function removePending(id) {
  return transaction('readwrite', store => store.delete(id));
}
export async function pendingFor(storyId) {
  const records = await transaction('readonly', store => store.getAll());
  return records.filter(clip => clip.storyId === storyId).sort((a, b) => a.position - b.position);
}
