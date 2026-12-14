// IndexedDB storage for prints.

const DB_NAME = 'pocket-instant';
const STORE = 'prints';
const connections = new Map();

function open(name) {
  if (connections.has(name)) return connections.get(name);
  const dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        s.createIndex('created', 'created');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { connections.delete(name); reject(req.error); };
  });
  connections.set(name, dbp);
  return dbp;
}

function tx(mode, fn, name = DB_NAME) {
  return open(name).then((db) => new Promise((resolve, reject) => {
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

// Keep only the framed copies for the current zine. Isolate these from the
// camera album so they never affect the last shot, album count or film pack.
const DRAFT_DB = 'pocket-instant-zine';
export const galleryDraft = {
  async covers() {
    const record = await tx('readonly', s => reqP(s.get('covers')), DRAFT_DB);
    return record?.images || {};
  },
  saveCovers(images) {
    return tx('readwrite', s => reqP(Object.keys(images).length
      ? s.put({ id: 'covers', images }) : s.delete('covers')), DRAFT_DB);
  },
  async load() {
    const record = await tx('readonly', s => reqP(s.get('gallery')), DRAFT_DB);
    return record?.prints || [];
  },
  save(prints) {
    return tx('readwrite', s => reqP(prints.length
      ? s.put({ id: 'gallery', prints }) : s.delete('gallery')), DRAFT_DB);
  },
};
