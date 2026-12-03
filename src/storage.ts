import {
  AccentPreset,
  AppPreferences,
  DEFAULT_PREFS,
  DEFAULT_SHIFTS,
  DEFAULT_SHIFT_IDS,
  Entries,
  Shift,
  getEntryImageKeys,
  hasEntryContent,
} from './types';

export const STORAGE_KEYS = {
  shifts: 'shifter-shifts',
  entries: 'shifter-entries',
  theme: 'agenda-org-theme',
  prefs: 'agenda-org-prefs-v3',
} as const;

const VALID_ACCENTS: AccentPreset[] = [
  'moss',
  'graphite',
  'sapphire',
  'ruby',
  'gold',
  'amethyst',
  'turquoise',
  'rose',
];

export function readLocal<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignora erro caso armazenamento esteja indisponível
  }
}

export function readPrefs(): AppPreferences {
  const raw = readLocal<Record<string, unknown>>(STORAGE_KEYS.prefs, {});
  let accent: AccentPreset = DEFAULT_PREFS.accent;
  const rawAccent = String(raw.accent ?? '');
  if ((VALID_ACCENTS as string[]).includes(rawAccent)) {
    accent = rawAccent as AccentPreset;
  } else if (rawAccent === 'copper') {
    accent = 'gold';
  } else if (rawAccent === 'emerald') {
    accent = 'moss';
  }

  return {
    accent,
    outdoorMode: Boolean(raw.outdoorMode),
    density: raw.density === 'comfortable' ? 'comfortable' : 'compact',
    privacyMode: Boolean(raw.privacyMode),
    storageLimitGb:
      typeof raw.storageLimitGb === 'number' && raw.storageLimitGb >= 0.5
        ? raw.storageLimitGb
        : DEFAULT_PREFS.storageLimitGb,
    autoCloudBackup: Boolean(raw.autoCloudBackup),
    backupSequence:
      typeof raw.backupSequence === 'number' && raw.backupSequence >= 0
        ? Math.floor(raw.backupSequence)
        : 0,
    googleClientId: typeof raw.googleClientId === 'string' && raw.googleClientId.trim() ? raw.googleClientId.trim() : DEFAULT_PREFS.googleClientId,
    googleAccountEmail: typeof raw.googleAccountEmail === 'string' ? raw.googleAccountEmail : '',
    lastCloudBackupAt: typeof raw.lastCloudBackupAt === 'string' ? raw.lastCloudBackupAt : '',
    lastCloudBackupName: typeof raw.lastCloudBackupName === 'string' ? raw.lastCloudBackupName : '',
    monthlyGoals:
      raw.monthlyGoals && typeof raw.monthlyGoals === 'object'
        ? (raw.monthlyGoals as Record<string, number>)
        : {},
    monthNotes:
      raw.monthNotes && typeof raw.monthNotes === 'object'
        ? (raw.monthNotes as Record<string, string>)
        : {},
    tags:
      Array.isArray(raw.tags) && raw.tags.length > 0
        ? (raw.tags as AppPreferences['tags'])
        : DEFAULT_PREFS.tags,
  };
}

export function writePrefs(prefs: AppPreferences): void {
  writeLocal(STORAGE_KEYS.prefs, prefs);
}

export function sanitizeEntries(rawEntries: Entries): Entries {
  if (!rawEntries || typeof rawEntries !== 'object') return {};
  const result: Entries = {};
  for (const [dateKey, list] of Object.entries(rawEntries)) {
    if (!Array.isArray(list)) continue;
    const cleaned = list
      .filter(Boolean)
      .map((entry) => {
        const imgs = getEntryImageKeys(entry);
        return {
          ...entry,
          value: Number(entry.value || 0),
          cost: Number(entry.cost || 0),
          paymentStatus: entry.paymentStatus ?? 'paid',
          locationText: typeof entry.locationText === 'string' ? entry.locationText : '',
          locationCoords:
            entry.locationCoords &&
            typeof entry.locationCoords.lat === 'number' &&
            typeof entry.locationCoords.lng === 'number'
              ? entry.locationCoords
              : undefined,
          images: imgs,
          image: imgs[0],
          audios: Array.isArray(entry.audios) ? entry.audios : [],
          checklist: Array.isArray(entry.checklist) ? entry.checklist : [],
          tags: Array.isArray(entry.tags) ? entry.tags : [],
        };
      })
      .filter((entry) => hasEntryContent(entry));
    if (cleaned.length > 0) result[dateKey] = cleaned;
  }
  return result;
}

export function sanitizeShifts(rawShifts: Shift[], entries: Entries): Shift[] {
  const usedShiftIds = new Set<string>();
  Object.values(entries).forEach((list) => {
    list.forEach((entry) => {
      if (hasEntryContent(entry)) usedShiftIds.add(entry.shiftId);
    });
  });

  const baseList = Array.isArray(rawShifts) && rawShifts.length > 0 ? rawShifts : DEFAULT_SHIFTS;
  const seenIds = new Set<string>();
  const cleaned: Shift[] = [];

  for (const shift of baseList) {
    if (!shift || !shift.id || seenIds.has(shift.id)) continue;
    const isDefault = (DEFAULT_SHIFT_IDS as readonly string[]).includes(shift.id);
    const normalizedName = (shift.name || '').trim().toLowerCase();
    const isOrphanPlaceholder = !isDefault && normalizedName === 'novo turno' && !usedShiftIds.has(shift.id);
    if (isOrphanPlaceholder) continue;

    let patched = { ...shift };
    if (patched.id === 'manha' && patched.start === '08:00' && patched.end === '14:00') {
      patched = { ...patched, start: '08:00', end: '12:00' };
    } else if (patched.id === 'tarde' && patched.start === '14:00' && patched.end === '21:00') {
      patched = { ...patched, start: '12:00', end: '18:00' };
    } else if (patched.id === 'noite' && patched.start === '21:00' && patched.end === '07:00') {
      patched = { ...patched, start: '18:00', end: '00:00' };
    }

    seenIds.add(patched.id);
    cleaned.push(patched);
  }

  for (const def of DEFAULT_SHIFTS) {
    if (!seenIds.has(def.id)) cleaned.push(def);
  }

  return cleaned;
}

export function makeMediaKey(prefix: 'img' | 'aud', date: string, shiftId: string): string {
  return `${prefix}_${date}_${shiftId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('shifter-images', 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('images')) db.createObjectStore('images');
      if (!db.objectStoreNames.contains('audios')) db.createObjectStore('audios');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function saveImageOriginal(key: string, file: Blob): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction('images', 'readwrite');
        const req = tx.objectStore('images').put(file, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      })
  );
}

export function loadImageBlob(key: string): Promise<Blob | undefined> {
  return openDb()
    .then(
      (db) =>
        new Promise<Blob | undefined>((resolve) => {
          const req = db.transaction('images', 'readonly').objectStore('images').get(key);
          req.onsuccess = async () => {
            const res = req.result;
            if (res instanceof Blob) resolve(res);
            else if (typeof res === 'string' && res.startsWith('data:')) {
              try {
                const r = await fetch(res);
                resolve(await r.blob());
              } catch {
                resolve(undefined);
              }
            } else resolve(undefined);
          };
          req.onerror = () => resolve(undefined);
        })
    )
    .catch(() => undefined);
}

export function loadImageUrl(key: string): Promise<string | undefined> {
  return openDb()
    .then(
      (db) =>
        new Promise<string | undefined>((resolve) => {
          const req = db.transaction('images', 'readonly').objectStore('images').get(key);
          req.onsuccess = () => {
            const res = req.result;
            if (res instanceof Blob) resolve(URL.createObjectURL(res));
            else if (typeof res === 'string' && res.length > 0) resolve(res);
            else resolve(undefined);
          };
          req.onerror = () => resolve(undefined);
        })
    )
    .catch(() => undefined);
}

export function deleteImage(key: string): Promise<void> {
  return openDb()
    .then(
      (db) =>
        new Promise<void>((resolve) => {
          const req = db.transaction('images', 'readwrite').objectStore('images').delete(key);
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
        })
    )
    .catch(() => undefined);
}

export function saveAudioOriginal(key: string, blob: Blob): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction('audios', 'readwrite');
        const req = tx.objectStore('audios').put(blob, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      })
  );
}

export function loadAudioBlob(key: string): Promise<Blob | undefined> {
  return openDb()
    .then(
      (db) =>
        new Promise<Blob | undefined>((resolve) => {
          const req = db.transaction('audios', 'readonly').objectStore('audios').get(key);
          req.onsuccess = async () => {
            const res = req.result;
            if (res instanceof Blob) resolve(res);
            else if (typeof res === 'string' && res.startsWith('data:')) {
              try {
                const r = await fetch(res);
                resolve(await r.blob());
              } catch {
                resolve(undefined);
              }
            } else resolve(undefined);
          };
          req.onerror = () => resolve(undefined);
        })
    )
    .catch(() => undefined);
}

export function loadAudioUrl(key: string): Promise<string | undefined> {
  return openDb()
    .then(
      (db) =>
        new Promise<string | undefined>((resolve) => {
          const req = db.transaction('audios', 'readonly').objectStore('audios').get(key);
          req.onsuccess = () => {
            const res = req.result;
            if (res instanceof Blob) resolve(URL.createObjectURL(res));
            else if (typeof res === 'string' && res.length > 0) resolve(res);
            else resolve(undefined);
          };
          req.onerror = () => resolve(undefined);
        })
    )
    .catch(() => undefined);
}

export function deleteAudio(key: string): Promise<void> {
  return openDb()
    .then(
      (db) =>
        new Promise<void>((resolve) => {
          const req = db.transaction('audios', 'readwrite').objectStore('audios').delete(key);
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
        })
    )
    .catch(() => undefined);
}

export function revokeIfBlobUrl(url?: string): void {
  if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
}

export type StorageStats = {
  imageCount: number;
  audioCount: number;
  totalBytes: number;
};

async function readStoreEntries(storeName: 'images' | 'audios'): Promise<[string, Blob | string][]> {
  const db = await openDb();
  return new Promise((resolve) => {
    const out: [string, Blob | string][] = [];
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        out.push([String(cursor.key), cursor.value as Blob | string]);
        cursor.continue();
      } else {
        resolve(out);
      }
    };
    req.onerror = () => resolve([]);
  });
}

export async function getStorageStats(): Promise<StorageStats> {
  try {
    const [imgs, auds] = await Promise.all([readStoreEntries('images'), readStoreEntries('audios')]);
    const byteSize = (v: Blob | string) => (v instanceof Blob ? v.size : v.length);
    const totalBytes =
      imgs.reduce((s, [, v]) => s + byteSize(v), 0) +
      auds.reduce((s, [, v]) => s + byteSize(v), 0);
    return { imageCount: imgs.length, audioCount: auds.length, totalBytes };
  } catch {
    return { imageCount: 0, audioCount: 0, totalBytes: 0 };
  }
}

export async function cleanOldMedia(
  entries: Entries,
  currentMonthPrefix: string
): Promise<{ nextEntries: Entries; removedCount: number }> {
  let removedCount = 0;
  const nextEntries: Entries = {};
  for (const [dateKey, list] of Object.entries(entries)) {
    const isOld = dateKey.slice(0, 7) < currentMonthPrefix;
    if (!isOld) {
      nextEntries[dateKey] = list;
      continue;
    }
    const updatedList = [];
    for (const entry of list) {
      const imgs = getEntryImageKeys(entry);
      const auds = Array.isArray(entry.audios) ? entry.audios : [];
      for (const k of imgs) {
        await deleteImage(k);
        removedCount++;
      }
      for (const a of auds) {
        await deleteAudio(a.key);
        removedCount++;
      }
      updatedList.push({ ...entry, images: [], image: undefined, audios: [] });
    }
    nextEntries[dateKey] = updatedList;
  }
  return { nextEntries, removedCount };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function blobToRawBase64(blob: Blob): Promise<string> {
  return blobToDataUrl(blob).then((dataUrl) => {
    const idx = dataUrl.indexOf(',');
    return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function exportFullMediaPayload(): Promise<{
  images: Record<string, string>;
  audios: Record<string, string>;
}> {
  const [imgs, auds] = await Promise.all([readStoreEntries('images'), readStoreEntries('audios')]);
  const images: Record<string, string> = {};
  const audios: Record<string, string> = {};
  for (const [k, v] of imgs) {
    images[k] = v instanceof Blob ? await blobToDataUrl(v) : v;
  }
  for (const [k, v] of auds) {
    audios[k] = v instanceof Blob ? await blobToDataUrl(v) : v;
  }
  return { images, audios };
}

export async function importFullMediaPayload(media?: {
  images?: Record<string, string>;
  audios?: Record<string, string>;
}): Promise<void> {
  if (!media) return;
  if (media.images) {
    for (const [k, v] of Object.entries(media.images)) {
      if (typeof v === 'string' && v.startsWith('data:')) {
        const blob = await dataUrlToBlob(v);
        await saveImageOriginal(k, blob);
      }
    }
  }
  if (media.audios) {
    for (const [k, v] of Object.entries(media.audios)) {
      if (typeof v === 'string' && v.startsWith('data:')) {
        const blob = await dataUrlToBlob(v);
        await saveAudioOriginal(k, blob);
      }
    }
  }
}
