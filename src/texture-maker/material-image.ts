/**
 * The uploaded material image: decoded pixels in memory, and the original
 * file kept in this browser's IndexedDB so it survives a reload.
 * Nothing is sent to any server.
 */

export interface MaterialImage {
  bitmap: ImageBitmap;
  /** The original file, kept so a settings file can carry the image. */
  file: Blob;
  name: string;
  /** Pixel size of `bitmap` (may be smaller than the original file). */
  width: number;
  height: number;
  /** Pixel size of the original file. */
  originalWidth: number;
  originalHeight: number;
}

/** Largest side kept in memory; bigger photos are scaled down on load. */
const MAX_SIDE = 4096;
export const MAX_FILE_MB = 30;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'];

let current: MaterialImage | null = null;

export const getMaterialImage = () => current;

export function setMaterialImage(img: MaterialImage | null) {
  current?.bitmap.close();
  current = img;
}

/** Decode a file into a MaterialImage. Throws an Error with a user-facing message. */
export async function decodeImage(file: Blob, name: string): Promise<MaterialImage> {
  if (file.type && !ACCEPTED.includes(file.type)) {
    throw new Error('That file isn’t an image the browser can read. Use JPG, PNG or WebP.');
  }
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    throw new Error(`That image is over ${MAX_FILE_MB} MB. Save a smaller copy and try again.`);
  }
  let full: ImageBitmap;
  try {
    full = await createImageBitmap(file);
  } catch {
    throw new Error('The browser couldn’t open that image. Try saving it as JPG or PNG.');
  }
  const ow = full.width;
  const oh = full.height;
  const k = Math.min(1, MAX_SIDE / Math.max(ow, oh));
  let bitmap = full;
  if (k < 1) {
    bitmap = await createImageBitmap(full, {
      resizeWidth: Math.round(ow * k),
      resizeHeight: Math.round(oh * k),
      resizeQuality: 'high',
    });
    full.close();
  }
  return { bitmap, file, name, width: bitmap.width, height: bitmap.height, originalWidth: ow, originalHeight: oh };
}

// ---------- IndexedDB persistence ----------

const DB = 'hth-texture-maker';
const STORE = 'files';
const KEY = 'material-image';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close());
}

export async function storeImageFile(file: Blob, name: string): Promise<void> {
  try {
    await tx('readwrite', (s) => s.put({ file, name }, KEY));
  } catch {
    /* private mode or quota: the image still works until the page closes */
  }
}

export async function loadStoredImage(): Promise<MaterialImage | null> {
  try {
    const rec = (await tx('readonly', (s) => s.get(KEY))) as { file: Blob; name: string } | undefined;
    return rec ? await decodeImage(rec.file, rec.name) : null;
  } catch {
    return null;
  }
}

export async function clearStoredImage(): Promise<void> {
  try {
    await tx('readwrite', (s) => s.delete(KEY));
  } catch {
    /* nothing to clear */
  }
}
