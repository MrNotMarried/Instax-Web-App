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
    return tx('readwrite', async s => {
      const saved = await reqP(s.get(rec.id));
      if (!saved) throw new Error('Missing print');
      return reqP(s.put({...rec, moments: saved.moments || []}));
    });
  },
  async get(id) {
    return tx('readonly', (s) => reqP(s.get(id)));
  },
  async remove(id) {
    return tx('readwrite', (s) => reqP(s.delete(id)));
  },
  async batch(action, ids, moment) {
    if (['join','leave'].includes(action) && !moment) throw new Error('Missing album name');
    if (!['duplicate', 'delete', 'join', 'leave'].includes(action)) throw new Error('Unknown album action');
    const keys = [...new Set(ids)];
    const copiedAt = Date.now();
    return tx('readwrite', async store => {
      try {
        // Keep the original capture time for stamps. IndexedDB assigns new IDs.
        for (const key of keys) {
          if (action === 'delete') await reqP(store.delete(key));
          else {
            const record = await reqP(store.get(key));
            if (!record) throw new Error('Missing print');
            if (action === 'join' || action === 'leave') {
              const names = new Set(record.moments);
              if (action === 'join') names.add(moment);
              else names.delete(moment);
              record.moments = [...names];
              await reqP(store.put(record));
              continue;
            }
            delete record.id;
            record.copiedAt = copiedAt;
            await reqP(store.add(record));
          }
        }
      } catch (error) {
        try { store.transaction.abort(); } catch { /* already aborted */ }
        throw error;
      }
    });
  },
  async all() {
    const list = await tx('readonly', (s) => reqP(s.getAll()));
    return (list || []).sort((a, b) => (b.copiedAt ?? b.created) - (a.copiedAt ?? a.created));
  },
  async count() {
    return tx('readonly', (s) => reqP(s.count()));
  },
};

// Keep the framed copies and editable sources for the current zine. Isolate these from the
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
