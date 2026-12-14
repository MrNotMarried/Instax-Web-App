// IndexedDB storage for prints.

const DB_NAME = 'pocket-instant';
const STORE = 'prints';
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        s.createIndex('created', 'created');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbp = null; reject(req.error); };
  });
  return dbp;
}

function tx(mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const s = t.objectStore(STORE);
    let out;
    Promise.resolve(fn(s)).then((v) => { out = v; }, reject);
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const album = {
  async add(rec) {
    return tx('readwrite', (s) => reqP(s.add(rec)));
  },
  async put(rec) {
    return tx('readwrite', (s) => reqP(s.put(rec)));
  },
  async get(id) {
    return tx('readonly', (s) => reqP(s.get(id)));
  },
  async remove(id) {
    return tx('readwrite', (s) => reqP(s.delete(id)));
  },
  async all() {
    const list = await tx('readonly', (s) => reqP(s.getAll()));
    return (list || []).sort((a, b) => b.created - a.created);
  },
  async count() {
    return tx('readonly', (s) => reqP(s.count()));
  },
};
