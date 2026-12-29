import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';

// Hybrid storage: Capacitor Filesystem on Android (light metadata in IndexedDB), full IndexedDB on Web
const DB_NAME = 'bulavka_pdfs_db';
const STORE_NAME = 'pdfs';
const IMAGE_STORE_NAME = 'images';
const DB_VERSION = 2;
const FS_DIR = 'bulavka_pdfs';
const IMAGE_FS_DIR = 'bulavka_images';

interface StoredPdfRecord {
  name: string;
  bytes?: Uint8Array;
  fsPath?: string;
  sizeBytes: number;
  savedAt: number;
}

interface StoredImageRecord {
  dataUrl?: string;
  fsPath?: string;
  sizeBytes: number;
  savedAt: number;
}

const imageMemoryCache = new Map<string, string>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(IMAGE_STORE_NAME)) {
        db.createObjectStore(IMAGE_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function savePdfToStore(
  id: string,
  name: string,
  bytes: Uint8Array
): Promise<void> {
  let record: StoredPdfRecord;

  if (Capacitor.isNativePlatform()) {
    const fsPath = `${FS_DIR}/${id}.pdf`;
    await Filesystem.writeFile({
      path: fsPath,
      data: uint8ToBase64(bytes),
      directory: Directory.Data,
      recursive: true,
    });
    record = {
      name,
      fsPath,
      sizeBytes: bytes.byteLength,
      savedAt: Date.now(),
    };
  } else {
    record = {
      name,
      bytes,
      sizeBytes: bytes.byteLength,
      savedAt: Date.now(),
    };
  }

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadPdfFromStore(
  id: string
): Promise<{ name: string; bytes: Uint8Array } | null> {
  const db = await openDb();
  const rec = await new Promise<StoredPdfRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as StoredPdfRecord | undefined);
    req.onerror = () => reject(req.error);
  });

  if (!rec) return null;

  if (rec.fsPath && Capacitor.isNativePlatform()) {
    try {
      const file = await Filesystem.readFile({
        path: rec.fsPath,
        directory: Directory.Data,
      });
      const b64 = typeof file.data === 'string' ? file.data : '';
      return { name: rec.name, bytes: base64ToUint8(b64) };
    } catch {
      if (rec.bytes) return { name: rec.name, bytes: rec.bytes };
      return null;
    }
  }

  if (rec.bytes) {
    return { name: rec.name, bytes: rec.bytes };
  }
  return null;
}

export async function deletePdfFromStore(id: string): Promise<void> {
  const db = await openDb();
  const rec = await new Promise<StoredPdfRecord | undefined>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as StoredPdfRecord | undefined);
    req.onerror = () => resolve(undefined);
  });

  if (rec?.fsPath && Capacitor.isNativePlatform()) {
    try {
      await Filesystem.deleteFile({ path: rec.fsPath, directory: Directory.Data });
    } catch {
      // ignore missing file
    }
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveImageToStore(id: string, dataUrl: string): Promise<void> {
  imageMemoryCache.set(id, dataUrl);
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const approxBytes = Math.round((b64.length * 3) / 4);

  let record: StoredImageRecord;
  if (Capacitor.isNativePlatform()) {
    const fsPath = `${IMAGE_FS_DIR}/${id}.jpg`;
    await Filesystem.writeFile({
      path: fsPath,
      data: b64,
      directory: Directory.Data,
      recursive: true,
    });
    record = { fsPath, sizeBytes: approxBytes, savedAt: Date.now() };
  } else {
    record = { dataUrl, sizeBytes: approxBytes, savedAt: Date.now() };
  }

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IMAGE_STORE_NAME, 'readwrite');
    tx.objectStore(IMAGE_STORE_NAME).put(record, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadImageFromStore(id: string): Promise<string | null> {
  const cached = imageMemoryCache.get(id);
  if (cached) return cached;

  const db = await openDb();
  const rec = await new Promise<StoredImageRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(IMAGE_STORE_NAME, 'readonly');
    const req = tx.objectStore(IMAGE_STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as StoredImageRecord | undefined);
    req.onerror = () => reject(req.error);
  });
  if (!rec) return null;

  if (rec.fsPath && Capacitor.isNativePlatform()) {
    try {
      const file = await Filesystem.readFile({
        path: rec.fsPath,
        directory: Directory.Data,
      });
      const b64 = typeof file.data === 'string' ? file.data : '';
      if (b64) {
        const url = `data:image/jpeg;base64,${b64}`;
        imageMemoryCache.set(id, url);
        return url;
      }
    } catch {
      if (rec.dataUrl) {
        imageMemoryCache.set(id, rec.dataUrl);
        return rec.dataUrl;
      }
      return null;
    }
  }

  if (rec.dataUrl) {
    imageMemoryCache.set(id, rec.dataUrl);
    return rec.dataUrl;
  }
  return null;
}

export async function deleteImageFromStore(id: string): Promise<void> {
  imageMemoryCache.delete(id);
  const db = await openDb();
  const rec = await new Promise<StoredImageRecord | undefined>((resolve) => {
    const tx = db.transaction(IMAGE_STORE_NAME, 'readonly');
    const req = tx.objectStore(IMAGE_STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as StoredImageRecord | undefined);
    req.onerror = () => resolve(undefined);
  });

  if (rec?.fsPath && Capacitor.isNativePlatform()) {
    try {
      await Filesystem.deleteFile({ path: rec.fsPath, directory: Directory.Data });
    } catch {
      // ignore missing file
    }
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction(IMAGE_STORE_NAME, 'readwrite');
    tx.objectStore(IMAGE_STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getStorageStats(): Promise<{
  pdfCount: number;
  pdfMb: number;
  localStorageMb: number;
  totalMb: number;
}> {
  let pdfBytes = 0;
  let pdfCount = 0;
  let imageBytes = 0;
  try {
    const db = await openDb();
    const all = await new Promise<StoredPdfRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredPdfRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    pdfCount = all.length;
    for (const r of all) {
      pdfBytes += r.sizeBytes || r.bytes?.byteLength || 0;
    }

    if (db.objectStoreNames.contains(IMAGE_STORE_NAME)) {
      const imgs = await new Promise<StoredImageRecord[]>((resolve, reject) => {
        const tx = db.transaction(IMAGE_STORE_NAME, 'readonly');
        const req = tx.objectStore(IMAGE_STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as StoredImageRecord[]) || []);
        req.onerror = () => reject(req.error);
      });
      for (const img of imgs) {
        imageBytes += img.sizeBytes || 0;
      }
    }
  } catch {
    // ignore
  }

  let lsBytes = 0;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      const val = window.localStorage.getItem(key) || '';
      lsBytes += (key.length + val.length) * 2;
    }
  } catch {
    // ignore
  }

  const pdfMb = Number(((pdfBytes + imageBytes) / (1024 * 1024)).toFixed(2));
  const localStorageMb = Number((lsBytes / (1024 * 1024)).toFixed(2));
  return {
    pdfCount,
    pdfMb,
    localStorageMb,
    totalMb: Number((pdfMb + localStorageMb).toFixed(2)),
  };
}

export async function clearAllCachedPdfs(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Filesystem.rmdir({
        path: FS_DIR,
        directory: Directory.Data,
        recursive: true,
      });
    } catch {
      // directory might not exist
    }
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
