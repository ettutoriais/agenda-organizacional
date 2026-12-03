import { Entries, Entry, Shift } from './types';
import { blobToRawBase64 } from './storage';

export type AlarmPermissionsStatus = {
  canDrawOverlays: boolean;
  canScheduleExactAlarms: boolean;
  canUseFullScreenIntent: boolean;
  ignoringBatteryOptimizations: boolean;
};

export type DeviceStorageInfo = {
  availableBytes: number;
  totalBytes: number;
};

export type LocalBackupSaveResult = {
  saved: boolean;
  fileName: string;
  folder: string;
  sizeBytes: number;
  error?: string;
};

interface SystemAlarmBridge {
  scheduleAlarm: (opts: { id: string; title: string; subtitle: string; triggerAt: number }) => Promise<{ scheduled?: boolean }>;
  cancelAlarm: (opts: { id: string }) => Promise<{ canceled?: boolean }>;
  getAlarmPermissionsStatus?: () => Promise<AlarmPermissionsStatus>;
  openOverlaySettings?: () => Promise<void>;
  openExactAlarmSettings?: () => Promise<void>;
  openFullScreenIntentSettings?: () => Promise<void>;
  openBatterySettings?: () => Promise<void>;
  getDeviceStorageInfo?: () => Promise<DeviceStorageInfo>;
  saveMediaToDevice?: (opts: {
    base64: string;
    fileName: string;
    mimeType: string;
    kind: 'image' | 'audio';
  }) => Promise<{ saved?: boolean; path?: string }>;
  saveBackupFileToDownloads?: (opts: {
    content: string;
    fileName: string;
  }) => Promise<{ saved?: boolean; fileName?: string; folder?: string; sizeBytes?: number }>;
  openExternalUrl?: (opts: { url: string }) => Promise<{ opened?: boolean }>;
  consumePendingOAuth?: () => Promise<{ fragment?: string }>;
  scheduleDailyBackup?: () => Promise<{ scheduled?: boolean }>;
  cancelDailyBackup?: () => Promise<{ canceled?: boolean }>;
  consumePendingAutoBackup?: () => Promise<{ pending?: boolean; triggeredAt?: number }>;
}

interface CapacitorWindow extends Window {
  __handleAndroidBack?: () => 'handled' | 'exit';
  __onSmartAgendaOAuth?: (fragment: string) => void;
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      SystemAlarm?: SystemAlarmBridge;
    };
  };
}

function getAlarmPlugin(): SystemAlarmBridge | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as CapacitorWindow).Capacitor;
  return cap?.Plugins?.SystemAlarm ?? null;
}

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as CapacitorWindow).Capacitor;
  return Boolean(cap?.isNativePlatform?.() || cap?.Plugins?.SystemAlarm);
}

export function setGlobalAndroidBackHandler(handler: () => boolean): void {
  if (typeof window === 'undefined') return;
  (window as CapacitorWindow).__handleAndroidBack = () => (handler() ? 'handled' : 'exit');
}

export function setNativeOAuthListener(handler: ((fragment: string) => void) | undefined): void {
  if (typeof window === 'undefined') return;
  (window as CapacitorWindow).__onSmartAgendaOAuth = handler;
}

export async function openExternalBrowserUrl(url: string): Promise<boolean> {
  const plugin = getAlarmPlugin();
  if (plugin?.openExternalUrl) {
    try {
      const res = await plugin.openExternalUrl({ url });
      return Boolean(res?.opened);
    } catch {
      return false;
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}

export async function consumePendingNativeOAuth(): Promise<string> {
  const plugin = getAlarmPlugin();
  if (!plugin?.consumePendingOAuth) return '';
  try {
    const res = await plugin.consumePendingOAuth();
    return res?.fragment || '';
  } catch {
    return '';
  }
}

export async function getAlarmPermissionsStatus(): Promise<AlarmPermissionsStatus> {
  const plugin = getAlarmPlugin();
  if (plugin?.getAlarmPermissionsStatus) {
    try {
      return await plugin.getAlarmPermissionsStatus();
    } catch {
      // fallback
    }
  }
  return {
    canDrawOverlays: true,
    canScheduleExactAlarms: true,
    canUseFullScreenIntent: true,
    ignoringBatteryOptimizations: true,
  };
}

export async function openOverlaySettings(): Promise<void> {
  await getAlarmPlugin()?.openOverlaySettings?.().catch(() => undefined);
}

export async function openExactAlarmSettings(): Promise<void> {
  await getAlarmPlugin()?.openExactAlarmSettings?.().catch(() => undefined);
}

export async function openFullScreenIntentSettings(): Promise<void> {
  await getAlarmPlugin()?.openFullScreenIntentSettings?.().catch(() => undefined);
}

export async function openBatterySettings(): Promise<void> {
  await getAlarmPlugin()?.openBatterySettings?.().catch(() => undefined);
}

export async function getDeviceStorageInfo(): Promise<DeviceStorageInfo> {
  const plugin = getAlarmPlugin();
  if (plugin?.getDeviceStorageInfo) {
    try {
      const info = await plugin.getDeviceStorageInfo();
      if (info && info.totalBytes > 0) return info;
    } catch {
      // fallback web
    }
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      const total = Number(est.quota || 64 * 1024 * 1024 * 1024);
      const used = Number(est.usage || 0);
      return {
        totalBytes: total,
        availableBytes: Math.max(1024 * 1024 * 1024, total - used),
      };
    }
  } catch {
    // fallback
  }
  return {
    totalBytes: 64 * 1024 * 1024 * 1024,
    availableBytes: 32 * 1024 * 1024 * 1024,
  };
}

export function extForImageMime(mime: string): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  if (m.includes('heic')) return 'heic';
  if (m.includes('gif')) return 'gif';
  return 'jpg';
}

export function extForAudioMime(mime: string): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('mp4')) return 'mp4';
  if (m.includes('m4a') || m.includes('aac')) return 'm4a';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('ogg')) return 'ogg';
  return 'webm';
}

export async function downloadMediaToDevice(
  blob: Blob,
  baseName: string,
  kind: 'image' | 'audio'
): Promise<{ saved: boolean; fileName: string }> {
  const mime = blob.type || (kind === 'image' ? 'image/jpeg' : 'audio/mp4');
  const ext = kind === 'image' ? extForImageMime(mime) : extForAudioMime(mime);
  const safeBase =
    baseName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) ||
    (kind === 'image' ? 'SmartAgenda_Foto' : 'SmartAgenda_Audio');
  const fileName = `${safeBase}.${ext}`;

  const plugin = getAlarmPlugin();
  if (plugin?.saveMediaToDevice) {
    try {
      const base64 = await blobToRawBase64(blob);
      const res = await plugin.saveMediaToDevice({ base64, fileName, mimeType: mime, kind });
      if (res?.saved) return { saved: true, fileName };
    } catch {
      // cai no fallback abaixo
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { saved: true, fileName };
}

/**
 * Grava backup JSON REALMENTE no armazenamento interno do Android (Downloads/Smart Agenda)
 * via MediaStore nativo, ou baixa via navegador no PC. NUNCA finge que salvou se falhar.
 */
export async function saveBackupFileToDevice(
  jsonString: string,
  fileName: string
): Promise<LocalBackupSaveResult> {
  const byteSize = new Blob([jsonString]).size;
  const plugin = getAlarmPlugin();

  if (isNativeAndroidApp()) {
    if (!plugin?.saveBackupFileToDownloads) {
      return {
        saved: false,
        fileName,
        folder: '',
        sizeBytes: byteSize,
        error: 'Módulo nativo de gravação não encontrado nesta compilação do APK.',
      };
    }
    try {
      const res = await plugin.saveBackupFileToDownloads({ content: jsonString, fileName });
      if (res?.saved) {
        return {
          saved: true,
          fileName: res.fileName || fileName,
          folder: res.folder || 'Memória Interna > Downloads > Smart Agenda',
          sizeBytes: Number(res.sizeBytes || byteSize),
        };
      }
      return {
        saved: false,
        fileName,
        folder: '',
        sizeBytes: byteSize,
        error: 'O Android não confirmou a gravação do arquivo na pasta Downloads.',
      };
    } catch (err) {
      return {
        saved: false,
        fileName,
        folder: '',
        sizeBytes: byteSize,
        error: err instanceof Error ? err.message : 'Falha ao gravar arquivo na memória interna.',
      };
    }
  }

  try {
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return {
      saved: true,
      fileName,
      folder: 'Pasta Downloads do navegador',
      sizeBytes: byteSize,
    };
  } catch (err) {
    return {
      saved: false,
      fileName,
      folder: '',
      sizeBytes: byteSize,
      error: err instanceof Error ? err.message : 'Falha ao iniciar o download no navegador.',
    };
  }
}

export async function syncNativeDailyBackup(enabled: boolean): Promise<void> {
  const plugin = getAlarmPlugin();
  if (!plugin) return;
  if (enabled) await plugin.scheduleDailyBackup?.().catch(() => undefined);
  else await plugin.cancelDailyBackup?.().catch(() => undefined);
}

export async function consumePendingAutoBackup(): Promise<boolean> {
  const plugin = getAlarmPlugin();
  if (!plugin?.consumePendingAutoBackup) return false;
  try {
    const res = await plugin.consumePendingAutoBackup();
    return Boolean(res?.pending);
  } catch {
    return false;
  }
}

function parseTriggerTimestamp(dateIso: string, timeStr: string): number | null {
  const [y, m, d] = dateIso.split('-').map(Number);
  const [hh, mm] = (timeStr || '').split(':').map(Number);
  if (!y || !m || !d || !Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
}

export async function syncDayAlarms(dateIso: string, prevList: Entry[], nextList: Entry[], shifts: Shift[]): Promise<void> {
  const plugin = getAlarmPlugin();
  if (!plugin) return;

  const nextIds = new Set(nextList.map((e) => e.id));
  for (const oldEntry of prevList) {
    if (!nextIds.has(oldEntry.id)) {
      await plugin.cancelAlarm({ id: oldEntry.id }).catch(() => undefined);
    }
  }

  const now = Date.now();
  for (const entry of nextList) {
    if (!entry.alarm) {
      await plugin.cancelAlarm({ id: entry.id }).catch(() => undefined);
      continue;
    }
    const shift = shifts.find((s) => s.id === entry.shiftId);
    const alarmTime = entry.alarmTime || entry.eventTime || shift?.start || '';
    const triggerAt = parseTriggerTimestamp(dateIso, alarmTime);
    if (!triggerAt || triggerAt <= now) {
      await plugin.cancelAlarm({ id: entry.id }).catch(() => undefined);
      continue;
    }
    await plugin
      .scheduleAlarm({
        id: entry.id,
        title: entry.title.trim() || shift?.name || 'Evento Agendado',
        subtitle: `${shift?.name ?? 'Turno'} · Evento às ${entry.eventTime || alarmTime}`,
        triggerAt,
      })
      .catch(() => undefined);
  }
}

export async function syncAllAlarms(entries: Entries, shifts: Shift[]): Promise<void> {
  const plugin = getAlarmPlugin();
  if (!plugin) return;
  const now = Date.now();
  for (const [dateIso, list] of Object.entries(entries)) {
    for (const entry of list) {
      if (!entry.alarm) continue;
      const shift = shifts.find((s) => s.id === entry.shiftId);
      const alarmTime = entry.alarmTime || entry.eventTime || shift?.start || '';
      const triggerAt = parseTriggerTimestamp(dateIso, alarmTime);
      if (!triggerAt || triggerAt <= now) continue;
      await plugin
        .scheduleAlarm({
          id: entry.id,
          title: entry.title.trim() || shift?.name || 'Evento Agendado',
          subtitle: `${shift?.name ?? 'Turno'} · Evento às ${entry.eventTime || alarmTime}`,
          triggerAt,
        })
        .catch(() => undefined);
    }
  }
}
