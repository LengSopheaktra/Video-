// Real-time Auto-Save Engine (localStorage for all settings & per-template text + IndexedDB for user photos)

const LS_KEY = "khmer_studio_user_settings_v4";
const DB_NAME = "KhmerStudioMediaDB";
const STORE_NAME = "photos";

export function loadUserSettings() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveUserSettings(payload) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function openPhotoDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function savePhotosToDB(key, items) {
  try {
    const serialized = items
      .filter((it) => it && it.dataUrl)
      .map((it) => ({
        dataUrl: it.dataUrl,
        scale: it.scale ?? 1,
        panX: it.panX ?? 0,
        panY: it.panY ?? 0
      }));
    const db = await openPhotoDB();
    await new Promise((res, rej) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(serialized, key);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  } catch {}
}

export async function loadPhotosFromDB(key) {
  try {
    const db = await openPhotoDB();
    const list = await new Promise((res, rej) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const r = tx.objectStore(STORE_NAME).get(key);
      r.onsuccess = () => res(r.result || []);
      r.onerror = () => rej(r.error);
    });
    if (!Array.isArray(list) || !list.length) return [];
    const loaded = [];
    for (const entry of list) {
      const img = await new Promise((resolve) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => resolve(null);
        im.src = entry.dataUrl;
      });
      if (img) {
        loaded.push({
          img,
          dataUrl: entry.dataUrl,
          scale: entry.scale ?? 1,
          panX: entry.panX ?? 0,
          panY: entry.panY ?? 0
        });
      }
    }
    return loaded;
  } catch {
    return [];
  }
}

export async function clearPhotosInDB(key) {
  try {
    const db = await openPhotoDB();
    await new Promise((res) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => res();
    });
  } catch {}
}
