import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react';

export type ShiftIconId =
  | 'moon'
  | 'sun'
  | 'sunset'
  | 'camera'
  | 'trophy'
  | 'briefcase'
  | 'star'
  | 'car'
  | 'music'
  | 'dumbbell';

export type Shift = {
  id: string;
  name: string;
  short: string;
  color: string;
  icon: ShiftIconId | string;
  start: string;
  end: string;
};

export type PaymentStatus = 'paid' | 'pending' | 'deposit';

export type ChecklistItem = {
  id: string;
  text: string;
  done: boolean;
};

export type TagItem = {
  id: string;
  name: string;
  color: string;
};

export type AudioNote = {
  id: string;
  key: string;
  duration: number;
  createdAt: number;
  label?: string;
  peaks?: number[];
  mimeType?: string;
};

export type LocationCoords = {
  lat: number;
  lng: number;
};

export type Entry = {
  id: string;
  shiftId: string;
  title: string;
  notes: string;
  locationText?: string;
  locationCoords?: LocationCoords;
  value: number;
  cost?: number;
  paymentStatus?: PaymentStatus;
  eventTime: string;
  alarmTime: string;
  alarm: boolean;
  image?: string;
  images?: string[];
  audios?: AudioNote[];
  checklist?: ChecklistItem[];
  tags?: string[];
};

export type Entries = Record<string, Entry[]>;
export type Tab = 'agenda' | 'finance' | 'shifts';
export type ThemeMode = 'light' | 'dark';

// 8 Cores de Destaque: Musgo, Grafite, Safira + 5 novas (Rubi, Ouro, Ametista, Turquesa, Rosé)
export type AccentPreset =
  | 'moss'
  | 'graphite'
  | 'sapphire'
  | 'ruby'
  | 'gold'
  | 'amethyst'
  | 'turquoise'
  | 'rose';

export type GridDensity = 'compact' | 'comfortable';

export type AppPreferences = {
  accent: AccentPreset;
  outdoorMode: boolean;
  density: GridDensity;
  privacyMode: boolean;
  storageLimitGb: number;
  autoCloudBackup: boolean;
  backupSequence: number;
  googleClientId: string;
  googleAccountEmail: string;
  lastCloudBackupAt: string;
  lastCloudBackupName: string;
  monthlyGoals: Record<string, number>;
  monthNotes: Record<string, string>;
  tags: TagItem[];
};

export const APP_NAME = 'Smart Agenda';
export const APP_VERSION = '4.2.0';
export const OAUTH_REDIRECT_URI = 'https://ettutoriais.github.io/agenda-organizacional/oauth-callback.html';
export const DEFAULT_GOOGLE_CLIENT_ID = '941670138782-15jcgeomcle90oju3k7v634e2ooprjg7.apps.googleusercontent.com';
export const YOUTUBE_URL = 'https://www.youtube.com/@ettutoriais';
export const MAX_PHOTOS_PER_SHIFT = 10;
export const MAX_AUDIOS_PER_SHIFT = 10;
export const AUDIO_SPEEDS = [1, 1.3, 1.5, 1.75, 2, 2.25, 2.5] as const;

export const DEFAULT_SHIFT_IDS = ['madrugada', 'manha', 'tarde', 'noite'] as const;

export const PALETTES = [
  '#C9B6E4',
  '#F9E99B',
  '#F4A5C8',
  '#99D8D3',
  '#A9D9EE',
  '#F5AA91',
  '#C7E8CE',
];

export const DEFAULT_TAGS: TagItem[] = [
  { id: 'tag-confirmado', name: 'Confirmado', color: '#47B881' },
  { id: 'tag-urgente', name: 'Urgente', color: '#F59E0B' },
  { id: 'tag-externo', name: 'Externo', color: '#38BDF8' },
  { id: 'tag-vip', name: 'Destaque', color: '#C084FC' },
];

export const DEFAULT_PREFS: AppPreferences = {
  accent: 'moss',
  outdoorMode: false,
  density: 'compact',
  privacyMode: false,
  storageLimitGb: 5,
  autoCloudBackup: false,
  backupSequence: 0,
  googleClientId: DEFAULT_GOOGLE_CLIENT_ID,
  googleAccountEmail: '',
  lastCloudBackupAt: '',
  lastCloudBackupName: '',
  monthlyGoals: {},
  monthNotes: {},
  tags: DEFAULT_TAGS,
};

export const DEFAULT_SHIFTS: Shift[] = [
  { id: 'madrugada', name: 'Madrugada', short: 'Mad.', color: '#C9B6E4', icon: 'moon', start: '00:00', end: '06:00' },
  { id: 'manha', name: 'Manhã', short: 'Manh.', color: '#F9E99B', icon: 'sun', start: '08:00', end: '12:00' },
  { id: 'tarde', name: 'Tarde', short: 'Trd.', color: '#F4A5C8', icon: 'sunset', start: '12:00', end: '18:00' },
  { id: 'noite', name: 'Noite', short: 'Noite', color: '#99D8D3', icon: 'moon', start: '18:00', end: '00:00' },
];

export const SEED_ENTRIES: Entries = {};

export const PT_MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export const PT_MONTHS_SHORT = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];

export const WEEK_DAYS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

export function getEntryImageKeys(entry?: Entry): string[] {
  if (!entry) return [];
  const list = Array.isArray(entry.images) ? entry.images.filter(Boolean) : [];
  if (list.length > 0) return list.slice(0, MAX_PHOTOS_PER_SHIFT);
  if (entry.image) return [entry.image];
  return [];
}

export function getEntryAudios(entry?: Entry): AudioNote[] {
  if (!entry || !Array.isArray(entry.audios)) return [];
  return entry.audios.slice(0, MAX_AUDIOS_PER_SHIFT);
}

export function getEntryChecklist(entry?: Entry): ChecklistItem[] {
  if (!entry || !Array.isArray(entry.checklist)) return [];
  return entry.checklist;
}

export function getEntryTags(entry?: Entry): string[] {
  if (!entry || !Array.isArray(entry.tags)) return [];
  return entry.tags;
}

export function hasEntryContent(entry?: Entry): boolean {
  if (!entry) return false;
  return Boolean(
    entry.title.trim() ||
      entry.notes.trim() ||
      (entry.locationText && entry.locationText.trim()) ||
      entry.locationCoords ||
      Number(entry.value) > 0 ||
      Number(entry.cost || 0) > 0 ||
      getEntryImageKeys(entry).length > 0 ||
      getEntryAudios(entry).length > 0 ||
      getEntryChecklist(entry).length > 0 ||
      getEntryTags(entry).length > 0 ||
      entry.alarm
  );
}

export function toLocalIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatMoney(value: number, masked = false): string {
  if (masked) return 'R$ ••••';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBytesSmart(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
}

export function formatBackupFileName(seq: number, date = new Date()): string {
  const padded = String(Math.max(1, seq)).padStart(5, '0');
  const iso = toLocalIso(date);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `SmartAgenda_backup_${padded}_${iso}_${hh}-${mm}.json`;
}

export function daysForMonth(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1).getDay();
  const total = new Date(year, month + 1, 0).getDate();
  const cells = Math.ceil((first + total) / 7) * 7;
  return Array.from({ length: cells }, (_, i) =>
    i < first || i >= first + total ? null : new Date(year, month, i - first + 1)
  );
}

export function normalizeHex(hex: string): string {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) return `#${cleaned.toUpperCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return `#${cleaned
      .split('')
      .map((c) => c + c)
      .join('')
      .toUpperCase()}`;
  }
  return '#759F8C';
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const safe = normalizeHex(hex).slice(1);
  const value = Number.parseInt(safe, 16);
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getReadableTextColor(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? '#141820' : '#FFFFFF';
}

export function shiftStyle(color: string, theme: ThemeMode = 'light'): CSSProperties {
  const safe = normalizeHex(color);
  const { r, g, b } = hexToRgb(safe);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const bgAlpha = theme === 'dark' ? 0.19 : lum > 0.8 ? 0.28 : 0.2;
  const borderAlpha = theme === 'dark' ? 0.46 : lum > 0.8 ? 0.62 : 0.5;
  const glowAlpha = theme === 'dark' ? 0.28 : 0.18;
  return {
    '--shift': safe,
    '--shift-bg': hexToRgba(safe, bgAlpha),
    '--shift-border': hexToRgba(safe, borderAlpha),
    '--shift-glow': hexToRgba(safe, glowAlpha),
    '--shift-ink': getReadableTextColor(safe),
  } as CSSProperties;
}

export function makeShortName(name: string): string {
  const clean = name.trim();
  if (!clean) return 'Ext.';
  if (clean.length <= 5) return clean;
  return `${clean.slice(0, 4)}.`;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export function subtractMinutesFromTime(hhmm: string, minsBefore: number): string {
  const total = ((timeToMinutes(hhmm) - minsBefore) % 1440 + 1440) % 1440;
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function detectTimeConflicts(list: Entry[], shifts: Shift[]): string[] {
  const items = list
    .filter((e) => hasEntryContent(e))
    .map((e) => {
      const s = shifts.find((sh) => sh.id === e.shiftId);
      const t = e.eventTime || s?.start || '00:00';
      return {
        label: e.title.trim() || s?.name || 'Turno',
        time: t,
        mins: timeToMinutes(t),
      };
    })
    .sort((a, b) => a.mins - b.mins);

  const warnings: string[] = [];
  for (let i = 0; i < items.length - 1; i++) {
    const diff = items[i + 1].mins - items[i].mins;
    if (diff < 30) {
      warnings.push(
        diff === 0
          ? `Conflito: "${items[i].label}" e "${items[i + 1].label}" no mesmo horário (${items[i].time}).`
          : `Intervalo curto (${diff}min) entre "${items[i].label}" (${items[i].time}) e "${items[i + 1].label}" (${items[i + 1].time}).`
      );
    }
  }
  return warnings;
}

export function isAlarmFuture(dateIso: string, alarmTime: string): boolean {
  if (!dateIso || !alarmTime) return false;
  const [y, m, d] = dateIso.split('-').map(Number);
  const [hh, mm] = alarmTime.split(':').map(Number);
  if (!y || !m || !d || !Number.isFinite(hh) || !Number.isFinite(mm)) return false;
  return new Date(y, m - 1, d, hh, mm).getTime() > Date.now();
}

export function paymentStatusLabel(status?: PaymentStatus): string {
  if (status === 'pending') return 'Pendente';
  if (status === 'deposit') return 'Sinal';
  return 'Pago';
}

export function buildGoogleMapsUrl(coords?: LocationCoords, text?: string): string {
  if (coords) {
    return `https://www.google.com/maps/search/?api=1&query=${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}`;
  }
  const q = encodeURIComponent((text || '').trim());
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

export function haptic(_kind?: 'tap' | 'select' | 'success' | 'warn'): void {
  // Sem vibração em nenhum toque da interface
}

export function triggerRipple(event: ReactMouseEvent<HTMLElement>): void {
  const target = event.currentTarget;
  const rect = target.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height) * 1.4;
  const ripple = document.createElement('span');
  ripple.className = 'liquid-ripple-wave';
  ripple.style.width = `${size}px`;
  ripple.style.height = `${size}px`;
  ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
  ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
  target.appendChild(ripple);
  window.setTimeout(() => ripple.remove(), 440);
}
