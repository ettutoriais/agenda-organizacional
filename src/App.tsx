import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode, TouchEvent as ReactTouchEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Copy,
  FileText,
  Layers3,
  Moon,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  Tag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  APP_NAME,
  AppPreferences,
  DEFAULT_SHIFTS,
  Entries,
  Entry,
  MAX_PHOTOS_PER_SHIFT,
  PT_MONTHS,
  SEED_ENTRIES,
  Shift,
  Tab,
  TagItem,
  ThemeMode,
  WEEK_DAYS,
  YOUTUBE_URL,
  daysForMonth,
  formatBackupFileName,
  getEntryAudios,
  getEntryChecklist,
  getEntryImageKeys,
  getEntryTags,
  hasEntryContent,
  isAlarmFuture,
  shiftStyle,
  toLocalIso,
  triggerRipple,
} from './types';
import {
  STORAGE_KEYS,
  cleanOldMedia,
  exportFullMediaPayload,
  importFullMediaPayload,
  loadImageUrl,
  makeMediaKey,
  readLocal,
  readPrefs,
  revokeIfBlobUrl,
  sanitizeEntries,
  sanitizeShifts,
  saveImageOriginal,
  writeLocal,
  writePrefs,
} from './storage';
import {
  consumePendingAutoBackup,
  saveBackupFileToDevice,
  syncAllAlarms,
  syncDayAlarms,
  syncNativeDailyBackup,
} from './nativeAlarm';
import {
  cancelActiveGoogleSignIn,
  checkPendingNativeOAuthSession,
  clearSavedDriveSession,
  downloadLatestDriveBackup,
  ensureDriveSession,
  getSavedDriveSession,
  signInGoogleDrive,
  uploadFullDriveBackup,
} from './cloudBackup';
import { initBackSystem, useBackHandler } from './backStack';
import { SplashScreen } from './components/SplashScreen';
import { DayModal, RecurrenceFrequency } from './components/DayModal';
import { BatchEditModal, BatchPayload } from './components/BatchEditModal';
import { FinanceView } from './components/FinanceView';
import { ShiftSettings } from './components/ShiftSettings';
import { UpcomingEventData, UpcomingPreviewModal } from './components/UpcomingPreviewModal';
import {
  AlarmPermissionsPopup,
  AppSettingsPopup,
  BackupResultInfo,
  BackupResultPopup,
  CloudActionState,
  CloudBackupPopup,
  GlobalSearchPopup,
  MonthNotesPopup,
  MonthYearPickerPopup,
  WeeklySummaryPopup,
} from './components/UtilityPopups';

const EMPTY_ENTRIES: Entry[] = [];
const TAB_ORDER: Tab[] = ['agenda', 'finance', 'shifts'];

type ToastState = {
  id: number;
  message: string;
  durationMs: number;
  undoSnapshot?: Entries;
};

function formatCountdownHMS(diffMs: number): string {
  const totalSec = Math.max(0, Math.floor(diffMs / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const hh = String(hours).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (days > 0) return `${days}d ${hh}h ${mm}m ${ss}s`;
  return `${hh}h ${mm}m ${ss}s`;
}

function LiveCountdownBadge({ targetMs }: { targetMs: number }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [targetMs]);

  return (
    <span className="live-countdown tabular-nums">
      <Clock size={11} /> Em {formatCountdownHMS(targetMs - nowMs)}
    </span>
  );
}

function YouTubeBadgeIcon() {
  return (
    <svg width="17" height="12" viewBox="0 0 24 17" fill="none" aria-hidden="true">
      <rect width="24" height="17" rx="4.5" fill="#FF0000" />
      <path d="M9.8 4.8L16.2 8.5L9.8 12.2V4.8Z" fill="#FFFFFF" />
    </svg>
  );
}

function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [minuteTick, setMinuteTick] = useState(() => Date.now());
  const todayIso = toLocalIso(new Date(minuteTick));

  const [tab, setTab] = useState<Tab>('agenda');
  const [tabDir, setTabDir] = useState(0);
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [monthDir, setMonthDir] = useState(0);
  const [todayPulseKey, setTodayPulseKey] = useState(0);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = readLocal<ThemeMode>(STORAGE_KEYS.theme, 'light');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [prefs, setPrefs] = useState<AppPreferences>(() => readPrefs());

  const [entries, setEntries] = useState<Entries>(() => {
    const raw = readLocal<Entries>(STORAGE_KEYS.entries, SEED_ENTRIES);
    const cleaned = sanitizeEntries(raw);
    writeLocal(STORAGE_KEYS.entries, cleaned);
    return cleaned;
  });

  const [shifts, setShifts] = useState<Shift[]>(() => {
    const rawEntries = sanitizeEntries(readLocal<Entries>(STORAGE_KEYS.entries, SEED_ENTRIES));
    const rawShifts = readLocal<Shift[]>(STORAGE_KEYS.shifts, DEFAULT_SHIFTS);
    const cleaned = sanitizeShifts(rawShifts, rawEntries);
    writeLocal(STORAGE_KEYS.shifts, cleaned);
    return cleaned;
  });

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [upcomingPreviewOpen, setUpcomingPreviewOpen] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const [monthNotesOpen, setMonthNotesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cloudBackupOpen, setCloudBackupOpen] = useState(false);
  const [alarmPermOpen, setAlarmPermOpen] = useState(false);
  const [cloudAction, setCloudAction] = useState<CloudActionState>('idle');
  const [backupResult, setBackupResult] = useState<BackupResultInfo | null>(null);

  const [tagFilterOpen, setTagFilterOpen] = useState(false);
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);

  const [batchMode, setBatchMode] = useState(false);
  const [batchSelectedDates, setBatchSelectedDates] = useState<string[]>([]);
  const [batchPopupOpen, setBatchPopupOpen] = useState(false);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [monthCovers, setMonthCovers] = useState<Record<string, string>>({});
  const coversRef = useRef<Record<string, string>>({});
  const [upcomingCoverUrl, setUpcomingCoverUrl] = useState<string | null>(null);
  const upcomingCoverRef = useRef<string | undefined>(undefined);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    initBackSystem();
  }, []);

  useBackHandler(tab !== 'agenda', () => switchTab('agenda'));
  useBackHandler(batchMode && !batchPopupOpen, () => {
    setBatchMode(false);
    setBatchSelectedDates([]);
  });
  useBackHandler(tagFilterOpen, () => setTagFilterOpen(false));

  useEffect(() => {
    const timer = window.setTimeout(() => setShowSplash(false), 580);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    void syncAllAlarms(entries, shifts);
    void syncNativeDailyBackup(prefs.autoCloudBackup);
    void checkPendingNativeOAuthSession()
      .then((session) => {
        if (session) {
          updatePrefs({ googleAccountEmail: session.email });
          setCloudAction('idle');
          showToast(`Conectado: ${session.email}`);
        }
      })
      .catch(() => undefined);
  }, []);

  // Verifica se o agendamento automático das 02:00 disparou e executa upload se conectado
  useEffect(() => {
    async function checkScheduledAutoBackup() {
      if (!prefs.autoCloudBackup) return;
      const pendingNative = await consumePendingAutoBackup();
      const now = new Date();
      const todayKey = toLocalIso(now);
      const lastDay = (prefs.lastCloudBackupAt || '').slice(0, 10);
      const passed2AM = now.getHours() >= 2 && lastDay !== todayKey;
      if ((pendingNative || passed2AM) && getSavedDriveSession()) {
        await runCloudBackup(true);
      }
    }
    void checkScheduledAutoBackup();
    const id = window.setInterval(() => {
      setMinuteTick(Date.now());
      void checkScheduledAutoBackup();
    }, 60000);
    return () => window.clearInterval(id);
  }, [prefs.autoCloudBackup, prefs.lastCloudBackupAt]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-accent', prefs.accent);
    root.setAttribute('data-outdoor', prefs.outdoorMode ? '1' : '0');
    root.setAttribute('data-density', prefs.density);
    writeLocal(STORAGE_KEYS.theme, theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#070A0F' : '#F2F5F9');
  }, [theme, prefs.accent, prefs.outdoorMode, prefs.density]);

  function showToast(message: string, undoSnapshot?: Entries) {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    const durationMs = undoSnapshot ? 30000 : 2500;
    const id = Date.now();
    setToast({ id, message, durationMs, undoSnapshot });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, durationMs);
  }

  function handleUndoToast() {
    if (!toast?.undoSnapshot) return;
    const restored = toast.undoSnapshot;
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setEntries(restored);
    writeLocal(STORAGE_KEYS.entries, restored);
    void syncAllAlarms(restored, shifts);
    setToast(null);
    showToast('Exclusão desfeita com sucesso');
  }

  function updatePrefs(patch: Partial<AppPreferences>) {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writePrefs(next);
      return next;
    });
  }

  function switchTab(nextTab: Tab) {
    if (nextTab === tab) return;
    setTabDir(TAB_ORDER.indexOf(nextTab) >= TAB_ORDER.indexOf(tab) ? 1 : -1);
    setBatchMode(false);
    setBatchSelectedDates([]);
    setTab(nextTab);
  }

  const monthDays = useMemo(
    () => daysForMonth(cursor.getFullYear(), cursor.getMonth()),
    [cursor]
  );
  const rowCount = Math.max(5, Math.ceil(monthDays.length / 7));
  const monthPrefix = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;

  const prevMonthDate = useMemo(
    () => new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1),
    [cursor]
  );
  const prevMonthPrefix = `${prevMonthDate.getFullYear()}-${String(
    prevMonthDate.getMonth() + 1
  ).padStart(2, '0')}`;

  const filteredEntries = useMemo<Entries>(() => {
    if (!activeTagFilter) return entries;
    const out: Entries = {};
    for (const [d, list] of Object.entries(entries)) {
      const matched = list.filter((e) => getEntryTags(e).includes(activeTagFilter));
      if (matched.length > 0) out[d] = matched;
    }
    return out;
  }, [entries, activeTagFilter]);

  useEffect(() => {
    let active = true;
    if (tab !== 'agenda') {
      Object.values(coversRef.current).forEach((u) => revokeIfBlobUrl(u));
      coversRef.current = {};
      setMonthCovers({});
      return;
    }

    const keysToLoad: { dateKey: string; imageKey: string }[] = [];
    Object.entries(filteredEntries).forEach(([dateKey, list]) => {
      if (!dateKey.startsWith(monthPrefix)) return;
      for (const item of list) {
        const keys = getEntryImageKeys(item);
        if (keys.length > 0) {
          keysToLoad.push({ dateKey, imageKey: keys[0] });
          break;
        }
      }
    });

    void Promise.all(
      keysToLoad.map(async (item) => [item.dateKey, await loadImageUrl(item.imageKey)] as const)
    ).then((results) => {
      if (!active) {
        results.forEach(([, url]) => revokeIfBlobUrl(url));
        return;
      }
      const next: Record<string, string> = {};
      results.forEach(([dateKey, url]) => {
        if (url) next[dateKey] = url;
      });
      Object.values(coversRef.current).forEach((oldUrl) => revokeIfBlobUrl(oldUrl));
      coversRef.current = next;
      setMonthCovers(next);
    });

    return () => {
      active = false;
      Object.values(coversRef.current).forEach((oldUrl) => revokeIfBlobUrl(oldUrl));
      coversRef.current = {};
    };
  }, [filteredEntries, monthPrefix, tab]);

  const monthEntries = useMemo(
    () => Object.entries(filteredEntries).filter(([date]) => date.startsWith(monthPrefix)),
    [filteredEntries, monthPrefix]
  );

  const monthEventTotalCount = useMemo(
    () => monthEntries.reduce((sum, [, list]) => sum + list.length, 0),
    [monthEntries]
  );

  const monthTotal = useMemo(
    () =>
      monthEntries.reduce(
        (sum, [, list]) => sum + list.reduce((a, e) => a + Number(e.value || 0), 0),
        0
      ),
    [monthEntries]
  );

  const monthCosts = useMemo(
    () =>
      monthEntries.reduce(
        (sum, [, list]) => sum + list.reduce((a, e) => a + Number(e.cost || 0), 0),
        0
      ),
    [monthEntries]
  );

  const prevMonthTotal = useMemo(
    () =>
      Object.entries(filteredEntries)
        .filter(([date]) => date.startsWith(prevMonthPrefix))
        .reduce(
          (sum, [, list]) => sum + list.reduce((a, e) => a + Number(e.value || 0), 0),
          0
        ),
    [filteredEntries, prevMonthPrefix]
  );

  const yearTotal = useMemo(
    () =>
      Object.entries(filteredEntries)
        .filter(([date]) => date.startsWith(`${cursor.getFullYear()}-`))
        .reduce(
          (sum, [, list]) => sum + list.reduce((a, e) => a + Number(e.value || 0), 0),
          0
        ),
    [filteredEntries, cursor]
  );

  const monthEventCounts = useMemo(
    () =>
      shifts.map((shift) => {
        const list = monthEntries
          .flatMap(([, dayList]) => dayList)
          .filter((e) => e.shiftId === shift.id);
        return {
          ...shift,
          count: list.length,
          total: list.reduce((a, e) => a + Number(e.value || 0), 0),
        };
      }),
    [shifts, monthEntries]
  );

  const nextUpcoming = useMemo<UpcomingEventData | null>(() => {
    const nowMs = minuteTick;
    let closest: (UpcomingEventData & { diffMs: number }) | null = null;

    Object.entries(entries).forEach(([dateKey, list]) => {
      const [y, m, d] = dateKey.split('-').map(Number);
      if (!y || !m || !d) return;
      list.forEach((entry) => {
        if (!hasEntryContent(entry)) return;
        const shift = shifts.find((s) => s.id === entry.shiftId);
        if (!shift) return;
        const timeStr = entry.eventTime || shift.start || '00:00';
        const [hh, mm] = timeStr.split(':').map(Number);
        const eventDate = new Date(
          y,
          m - 1,
          d,
          Number.isFinite(hh) ? hh : 0,
          Number.isFinite(mm) ? mm : 0
        );
        const diffMs = eventDate.getTime() - nowMs;
        if (diffMs >= -5 * 60000) {
          if (!closest || diffMs < closest.diffMs) {
            const imgs = getEntryImageKeys(entry);
            closest = {
              date: dateKey,
              entry,
              shift,
              eventDate,
              coverKey: imgs[0],
              diffMs: Math.max(0, diffMs),
            };
          }
        }
      });
    });

    return closest;
  }, [entries, shifts, minuteTick]);

  useEffect(() => {
    let active = true;
    const key = nextUpcoming?.coverKey;
    if (!key) {
      revokeIfBlobUrl(upcomingCoverRef.current);
      upcomingCoverRef.current = undefined;
      setUpcomingCoverUrl(null);
      return;
    }
    void loadImageUrl(key).then((url) => {
      if (!active) {
        revokeIfBlobUrl(url);
        return;
      }
      revokeIfBlobUrl(upcomingCoverRef.current);
      upcomingCoverRef.current = url;
      setUpcomingCoverUrl(url ?? null);
    });
    return () => {
      active = false;
      revokeIfBlobUrl(upcomingCoverRef.current);
      upcomingCoverRef.current = undefined;
    };
  }, [nextUpcoming?.coverKey]);

  const isUpcomingSoon = Boolean(
    nextUpcoming && nextUpcoming.eventDate.getTime() - minuteTick <= 2 * 3600 * 1000
  );

  function moveMonth(amount: number) {
    setMonthDir(amount);
    setCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + amount, 1));
  }

  function jumpToToday() {
    const currentNow = new Date();
    const target = new Date(currentNow.getFullYear(), currentNow.getMonth(), 1);
    setMonthDir(target.getTime() >= cursor.getTime() ? 1 : -1);
    setCursor(target);
    setTodayPulseKey((k) => k + 1);
  }

  function commitShifts(next: Shift[]) {
    setShifts(next);
    writeLocal(STORAGE_KEYS.shifts, next);
  }

  function commitEntries(date: string, list: Entry[], newShift?: Shift) {
    const nextShifts = newShift ? [...shifts, newShift] : shifts;
    if (newShift) commitShifts(nextShifts);

    const prevList = entries[date] ?? [];
    const filtered = list
      .map((e) => {
        const imgs = getEntryImageKeys(e);
        return { ...e, images: imgs, image: imgs[0] };
      })
      .filter((e) => hasEntryContent(e));

    const next = { ...entries };
    if (filtered.length > 0) next[date] = filtered;
    else delete next[date];

    setEntries(next);
    writeLocal(STORAGE_KEYS.entries, next);
    void syncDayAlarms(date, prevList, filtered, nextShifts);
  }

  function handleClearShiftWithUndo(date: string, shiftId: string, _removed: Entry) {
    const snapshot: Entries = JSON.parse(JSON.stringify(entries)) as Entries;
    const prevList = entries[date] ?? [];
    const remaining = prevList.filter((e) => e.shiftId !== shiftId);
    const next = { ...entries };
    if (remaining.length > 0) next[date] = remaining;
    else delete next[date];
    setEntries(next);
    writeLocal(STORAGE_KEYS.entries, next);
    void syncDayAlarms(date, prevList, remaining, shifts);
    showToast('Turno limpo · Desfazer (30s)', snapshot);
  }

  function handleDuplicateEntry(_sourceDate: string, targetDate: string, entry: Entry) {
    const cloned: Entry = {
      ...entry,
      id: `${targetDate}-${entry.shiftId}-${Date.now()}`,
      checklist: getEntryChecklist(entry).map((c) => ({ ...c, done: false })),
      images: [],
      image: undefined,
      audios: [],
    };
    const existing = entries[targetDate] ?? [];
    const merged = existing.some((e) => e.shiftId === entry.shiftId)
      ? existing.map((e) => (e.shiftId === entry.shiftId ? cloned : e))
      : [...existing, cloned];
    commitEntries(targetDate, merged);
    showToast(`Evento duplicado para ${targetDate.slice(8, 10)}/${targetDate.slice(5, 7)}`);
  }

  function handleCreateRecurrence(
    sourceDate: string,
    entry: Entry,
    frequency: RecurrenceFrequency,
    count: number
  ) {
    const [y, m, d] = sourceDate.split('-').map(Number);
    const nextEntries: Entries = { ...entries };
    for (let i = 1; i <= count; i++) {
      const target = new Date(y, m - 1, d);
      if (frequency === 'daily') target.setDate(target.getDate() + i);
      else if (frequency === 'weekly') target.setDate(target.getDate() + i * 7);
      else if (frequency === 'biweekly') target.setDate(target.getDate() + i * 14);
      else if (frequency === 'monthly') target.setMonth(target.getMonth() + i);

      const iso = toLocalIso(target);
      const cloned: Entry = {
        ...entry,
        id: `${iso}-${entry.shiftId}-${Date.now()}-${i}`,
        checklist: getEntryChecklist(entry).map((c) => ({ ...c, done: false })),
        images: [],
        image: undefined,
        audios: [],
      };
      const currList = nextEntries[iso] ?? [];
      nextEntries[iso] = currList.some((e) => e.shiftId === entry.shiftId)
        ? currList.map((e) => (e.shiftId === entry.shiftId ? cloned : e))
        : [...currList, cloned];
    }
    setEntries(nextEntries);
    writeLocal(STORAGE_KEYS.entries, nextEntries);
    void syncAllAlarms(nextEntries, shifts);
    showToast(`${count} repetições criadas`);
  }

  function handleCreateTag(name: string, color: string): TagItem {
    const created: TagItem = { id: `tag-${Date.now()}`, name, color };
    updatePrefs({ tags: [...prefs.tags, created] });
    return created;
  }

  function handleQuickUpdateValues(date: string, updatedList: Entry[]) {
    commitEntries(date, updatedList);
    showToast('Valores atualizados');
  }

  function toggleBatchDate(dateKey: string) {
    setBatchSelectedDates((prev) =>
      prev.includes(dateKey) ? prev.filter((d) => d !== dateKey) : [...prev, dateKey]
    );
  }

  async function applyBatchToSelectedDates(payload: BatchPayload) {
    if (batchSelectedDates.length === 0 || payload.shiftIds.length === 0) return;
    const nextEntries: Entries = { ...entries };

    for (const dateKey of batchSelectedDates) {
      const existingList = [...(nextEntries[dateKey] ?? [])];
      for (const shiftId of payload.shiftIds) {
        const shift = shifts.find((s) => s.id === shiftId);
        if (!shift) continue;

        const savedImgKeys: string[] = [];
        for (const file of payload.files.slice(0, MAX_PHOTOS_PER_SHIFT)) {
          const k = makeMediaKey('img', dateKey, shiftId);
          await saveImageOriginal(k, file);
          savedImgKeys.push(k);
        }

        const idx = existingList.findIndex((e) => e.shiftId === shiftId);
        const existing = idx >= 0 ? existingList[idx] : undefined;
        const mergedImgs =
          savedImgKeys.length > 0
            ? [...getEntryImageKeys(existing), ...savedImgKeys].slice(0, MAX_PHOTOS_PER_SHIFT)
            : getEntryImageKeys(existing);

        const updatedEntry: Entry = {
          id: existing?.id ?? `${dateKey}-${shiftId}`,
          shiftId,
          title: payload.title || existing?.title || shift.name,
          notes: payload.notes || existing?.notes || '',
          locationText: payload.locationText || existing?.locationText || '',
          locationCoords: payload.locationCoords ?? existing?.locationCoords,
          value: payload.value > 0 ? payload.value : existing?.value ?? 0,
          cost: payload.cost > 0 ? payload.cost : existing?.cost ?? 0,
          paymentStatus: payload.paymentStatus,
          eventTime: payload.eventTime || existing?.eventTime || shift.start,
          alarm: payload.alarm ? true : existing?.alarm ?? false,
          alarmTime: payload.alarm
            ? payload.alarmTime || payload.eventTime || shift.start
            : existing?.alarmTime ?? '',
          images: mergedImgs,
          image: mergedImgs[0],
          audios: existing?.audios ?? [],
          checklist: existing?.checklist ?? [],
          tags: existing?.tags ?? [],
        };

        if (idx >= 0) existingList[idx] = updatedEntry;
        else existingList.push(updatedEntry);
      }
      const prevDay = entries[dateKey] ?? [];
      nextEntries[dateKey] = existingList;
      void syncDayAlarms(dateKey, prevDay, existingList, shifts);
    }

    setEntries(nextEntries);
    writeLocal(STORAGE_KEYS.entries, nextEntries);
    setBatchPopupOpen(false);
    setBatchMode(false);
    const totalDays = batchSelectedDates.length;
    setBatchSelectedDates([]);
    showToast(`Turnos aplicados em ${totalDays} ${totalDays === 1 ? 'dia' : 'dias'}`);
  }

  function clearSelectedBatchDates() {
    if (batchSelectedDates.length === 0) return;
    const snapshot: Entries = JSON.parse(JSON.stringify(entries)) as Entries;
    const nextEntries: Entries = { ...entries };
    for (const dateKey of batchSelectedDates) {
      const prev = nextEntries[dateKey] ?? [];
      delete nextEntries[dateKey];
      void syncDayAlarms(dateKey, prev, [], shifts);
    }
    setEntries(nextEntries);
    writeLocal(STORAGE_KEYS.entries, nextEntries);
    const count = batchSelectedDates.length;
    setBatchSelectedDates([]);
    setBatchMode(false);
    showToast(`${count} ${count === 1 ? 'dia limpo' : 'dias limpos'} · Desfazer (30s)`, snapshot);
  }

  /* ==================== BACKUP EM NUVEM (GOOGLE DRIVE) + BACKUP LOCAL ==================== */
  function summarizeBackupContents(targetEntries: Entries, mediaObj?: { images?: Record<string, string>; audios?: Record<string, string> }) {
    const eventCount = Object.values(targetEntries).reduce((s, list) => s + list.length, 0);
    const imgCount = mediaObj?.images ? Object.keys(mediaObj.images).length : 0;
    const audCount = mediaObj?.audios ? Object.keys(mediaObj.audios).length : 0;
    const parts = [`${eventCount} ${eventCount === 1 ? 'evento' : 'eventos'}`];
    if (imgCount > 0) parts.push(`${imgCount} ${imgCount === 1 ? 'foto' : 'fotos'}`);
    if (audCount > 0) parts.push(`${audCount} ${audCount === 1 ? 'áudio' : 'áudios'}`);
    return parts.join(' · ');
  }

  async function buildCompleteBackupPayload(nextSeq: number) {
    const media = await exportFullMediaPayload();
    const now = new Date();
    const fileName = formatBackupFileName(nextSeq, now);
    const payload = {
      app: `${APP_NAME} — by: ET Tutoriais`,
      fullMedia: true,
      sequence: nextSeq,
      backupFileName: fileName,
      shifts,
      entries,
      prefs: { ...prefs, backupSequence: nextSeq },
      media,
      exportedAt: now.toISOString(),
    };
    const jsonString = JSON.stringify(payload);
    return {
      fileName,
      jsonString,
      nowIso: now.toISOString(),
      sizeBytes: new Blob([jsonString]).size,
      summary: summarizeBackupContents(entries, media),
    };
  }

  async function applyRestoredBackupText(rawText: string) {
    const data = JSON.parse(rawText) as {
      sequence?: number;
      shifts?: Shift[];
      entries?: Entries;
      prefs?: Partial<AppPreferences>;
      media?: { images?: Record<string, string>; audios?: Record<string, string> };
    };
    if (!data.shifts || !data.entries) {
      throw new Error('O arquivo selecionado não é um backup válido do Smart Agenda.');
    }
    if (data.media) await importFullMediaPayload(data.media);
    const cleanedEntries = sanitizeEntries(data.entries);
    const cleanedShifts = sanitizeShifts(data.shifts, cleanedEntries);
    commitShifts(cleanedShifts);
    setEntries(cleanedEntries);
    writeLocal(STORAGE_KEYS.entries, cleanedEntries);
    if (data.prefs) {
      updatePrefs({
        ...data.prefs,
        googleClientId: prefs.googleClientId,
        backupSequence: Math.max(
          prefs.backupSequence,
          Number(data.sequence || data.prefs.backupSequence || 0)
        ),
      });
    }
    void syncAllAlarms(cleanedEntries, cleanedShifts);
    return {
      summary: summarizeBackupContents(cleanedEntries, data.media),
    };
  }

  async function handleGoogleSignIn() {
    setCloudAction('signing-in');
    try {
      const session = await signInGoogleDrive(prefs.googleClientId, false);
      updatePrefs({ googleAccountEmail: session.email });
      showToast(`Conectado: ${session.email}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao conectar com o Google.';
      if (!msg.toLowerCase().includes('cancelado')) {
        setBackupResult({
          success: false,
          title: 'Login Google não concluído',
          errorDetail: msg,
        });
      } else {
        showToast(msg);
      }
    } finally {
      setCloudAction('idle');
    }
  }

  function handleCancelGoogleSignIn() {
    cancelActiveGoogleSignIn();
    setCloudAction('idle');
  }

  function handleGoogleSignOut() {
    clearSavedDriveSession();
    updatePrefs({ googleAccountEmail: '', autoCloudBackup: false });
    void syncNativeDailyBackup(false);
    showToast('Conta Google desconectada');
  }

  async function runCloudBackup(silent = false) {
    if (!silent) setCloudAction('uploading');
    try {
      const hasSession = Boolean(getSavedDriveSession());
      if (!hasSession && !silent) setCloudAction('signing-in');
      const session = await ensureDriveSession(prefs.googleClientId);
      if (!silent) setCloudAction('uploading');

      const nextSeq = prefs.backupSequence + 1;
      const { fileName, jsonString, nowIso, sizeBytes, summary } =
        await buildCompleteBackupPayload(nextSeq);
      await uploadFullDriveBackup(session.accessToken, fileName, jsonString);
      updatePrefs({
        googleAccountEmail: session.email,
        backupSequence: nextSeq,
        lastCloudBackupAt: nowIso,
        lastCloudBackupName: fileName,
      });
      if (!silent) {
        setBackupResult({
          success: true,
          title: 'Backup salvo no Google Drive!',
          fileName,
          locationLabel: `Google Drive (${session.email}) > Pasta privada do Smart Agenda`,
          sizeBytes,
          summaryText: summary,
        });
      }
    } catch (err) {
      if (!silent) {
        setBackupResult({
          success: false,
          title: 'Falha no backup em nuvem',
          errorDetail:
            err instanceof Error ? err.message : 'Erro ao enviar backup para o Google Drive.',
        });
      }
    } finally {
      if (!silent) setCloudAction('idle');
    }
  }

  async function handleRestoreLatestCloud() {
    setCloudAction('restoring');
    try {
      const hasSession = Boolean(getSavedDriveSession());
      if (!hasSession) setCloudAction('signing-in');
      const session = await ensureDriveSession(prefs.googleClientId);
      setCloudAction('restoring');
      updatePrefs({ googleAccountEmail: session.email });
      const { file, rawText } = await downloadLatestDriveBackup(session.accessToken);
      const { summary } = await applyRestoredBackupText(rawText);
      setCloudBackupOpen(false);
      setBackupResult({
        success: true,
        title: 'Backup da nuvem restaurado!',
        fileName: file.name,
        locationLabel: `Google Drive (${session.email})`,
        sizeBytes: new Blob([rawText]).size,
        summaryText: summary,
      });
    } catch (err) {
      setBackupResult({
        success: false,
        title: 'Não foi possível restaurar da nuvem',
        errorDetail:
          err instanceof Error ? err.message : 'Erro ao buscar backup no Google Drive.',
      });
    } finally {
      setCloudAction('idle');
    }
  }

  function handleToggleAutoBackup(enabled: boolean) {
    updatePrefs({ autoCloudBackup: enabled });
    void syncNativeDailyBackup(enabled);
    showToast(enabled ? 'Backup automático às 02:00 ativado' : 'Backup automático desativado');
  }

  async function exportLightBackupLocal() {
    setCloudAction('local-export');
    try {
      const nextSeq = prefs.backupSequence + 1;
      const fileName = formatBackupFileName(nextSeq).replace('.json', '_leve.json');
      const jsonString = JSON.stringify(
        {
          app: `${APP_NAME} — by: ET Tutoriais`,
          sequence: nextSeq,
          shifts,
          entries,
          prefs: { ...prefs, backupSequence: nextSeq },
          exportedAt: new Date().toISOString(),
        },
        null,
        2
      );
      const res = await saveBackupFileToDevice(jsonString, fileName);
      if (res.saved) {
        updatePrefs({ backupSequence: nextSeq });
        setBackupResult({
          success: true,
          title: 'Backup local salvo com sucesso!',
          fileName: res.fileName,
          locationLabel: res.folder,
          sizeBytes: res.sizeBytes,
          summaryText: `${summarizeBackupContents(entries)} (JSON leve sem mídias)`,
        });
      } else {
        setBackupResult({
          success: false,
          title: 'Falha ao salvar backup local',
          errorDetail: res.error,
        });
      }
    } finally {
      setCloudAction('idle');
    }
  }

  async function exportFullBackupLocal() {
    setCloudAction('local-export');
    try {
      const nextSeq = prefs.backupSequence + 1;
      const { fileName, jsonString, summary } = await buildCompleteBackupPayload(nextSeq);
      const res = await saveBackupFileToDevice(jsonString, fileName);
      if (res.saved) {
        updatePrefs({ backupSequence: nextSeq });
        setBackupResult({
          success: true,
          title: 'Backup completo salvo!',
          fileName: res.fileName,
          locationLabel: res.folder,
          sizeBytes: res.sizeBytes,
          summaryText: summary,
        });
      } else {
        setBackupResult({
          success: false,
          title: 'Falha ao salvar backup completo',
          errorDetail: res.error,
        });
      }
    } catch (err) {
      setBackupResult({
        success: false,
        title: 'Falha ao gerar backup completo',
        errorDetail: err instanceof Error ? err.message : 'Erro desconhecido ao gerar o arquivo.',
      });
    } finally {
      setCloudAction('idle');
    }
  }

  function importBackupLocal(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setCloudAction('restoring');
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = String(reader.result);
        const { summary } = await applyRestoredBackupText(raw);
        setCloudBackupOpen(false);
        setBackupResult({
          success: true,
          title: 'Backup local restaurado!',
          fileName: file.name,
          locationLabel: 'Arquivo local selecionado do aparelho',
          sizeBytes: file.size,
          summaryText: summary,
        });
      } catch (err) {
        setBackupResult({
          success: false,
          title: 'Falha ao restaurar backup local',
          errorDetail:
            err instanceof Error
              ? err.message
              : 'Arquivo corrompido ou incompatível com o Smart Agenda.',
        });
      } finally {
        setCloudAction('idle');
      }
    };
    reader.onerror = () => {
      setCloudAction('idle');
      setBackupResult({
        success: false,
        title: 'Erro ao ler o arquivo selecionado',
        errorDetail: 'Não foi possível abrir o arquivo escolhido na memória do celular.',
      });
    };
    reader.readAsText(file);
  }

  async function handleCleanOldMedia() {
    const currentIsoMonth = toLocalIso(new Date()).slice(0, 7);
    const { nextEntries, removedCount } = await cleanOldMedia(entries, currentIsoMonth);
    setEntries(nextEntries);
    writeLocal(STORAGE_KEYS.entries, nextEntries);
    showToast(
      removedCount > 0
        ? `${removedCount} mídias antigas removidas`
        : 'Nenhuma mídia de meses anteriores para limpar'
    );
  }

  function jumpToDate(dateIso: string) {
    const [y, m] = dateIso.split('-').map(Number);
    if (y && m) setCursor(new Date(y, m - 1, 1));
    setTab('agenda');
    setSelectedDate(dateIso);
  }

  function onCalendarTouchStart(e: ReactTouchEvent<HTMLElement>) {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }

  function onCalendarTouchEnd(e: ReactTouchEvent<HTMLElement>) {
    if (!swipeStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - swipeStartRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      moveMonth(dx < 0 ? 1 : -1);
    }
  }

  const navItems: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'agenda', label: 'Agenda', icon: <CalendarDays size={18} /> },
    { id: 'finance', label: 'Financeiro', icon: <Wallet size={18} /> },
    { id: 'shifts', label: 'Turnos', icon: <Layers3 size={18} /> },
  ];

  const selectedDayEntries = selectedDate ? (entries[selectedDate] ?? EMPTY_ENTRIES) : EMPTY_ENTRIES;
  const activeTagObj = activeTagFilter ? prefs.tags.find((t) => t.id === activeTagFilter) : null;
  const hasMonthNote = Boolean((prefs.monthNotes[monthPrefix] || '').trim());
  const isBatchDockVisible = batchMode && tab === 'agenda';

  return (
    <div className="liquid-canvas">
      <SplashScreen visible={showSplash} />

      <div className="ambient-backdrop" aria-hidden="true">
        <span className="ambient-orb orb-1" />
        <span className="ambient-orb orb-2" />
        <span className="ambient-orb orb-3" />
      </div>

      <main className="app-shell zero-scroll-shell">
        <header className="topbar-stacked">
          {/* Linha 1: Smart Agenda centralizado + by: ET Tutoriais (fino/menor) + ícone YouTube ao lado */}
          <div className="topbar-brand-line">
            <h1>{APP_NAME}</h1>
            <span className="brand-by-inline">by: ET Tutoriais</span>
            <a
              href={YOUTUBE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="yt-link-badge"
              aria-label="Abrir canal ET Tutoriais no YouTube"
              title="Canal ET Tutoriais no YouTube"
            >
              <YouTubeBadgeIcon />
            </a>
          </div>

          {/* Linha 2: Contador de eventos do mês à esquerda + ícones maiores bem espaçados + chave de tema */}
          <div className="topbar-tools-line">
            <span className="top-events-pill tabular-nums" title="Eventos no mês selecionado">
              {monthEventTotalCount} {monthEventTotalCount === 1 ? 'ev.' : 'ev.'}
            </span>

            <div className="top-tools-group">
              <button
                type="button"
                className="icon-button top-tool-btn lg"
                onClick={() => setSearchOpen(true)}
                aria-label="Buscar eventos"
                title="Busca global"
              >
                <Search size={18} />
              </button>
              <button
                type="button"
                className="icon-button top-tool-btn lg"
                onClick={() => setWeeklyOpen(true)}
                aria-label="Resumo da semana"
                title="Próximos 7 dias"
              >
                <CalendarRange size={18} />
              </button>
              <button
                type="button"
                className={`icon-button top-tool-btn lg ${prefs.googleAccountEmail ? 'has-dot' : ''}`}
                onClick={() => setCloudBackupOpen(true)}
                aria-label="Backup e Nuvem"
                title="Backup Google Drive e Local"
              >
                <Cloud size={18} />
              </button>
              <button
                type="button"
                className={`icon-button top-tool-btn lg ${hasMonthNote ? 'has-dot' : ''}`}
                onClick={() => setMonthNotesOpen(true)}
                aria-label="Bloco de notas do mês"
                title="Notas do mês"
              >
                <FileText size={18} />
              </button>
              <button
                type="button"
                className="icon-button top-tool-btn lg"
                onClick={() => setSettingsOpen(true)}
                aria-label="Configurações"
                title="Aparência e Armazenamento"
              >
                <SlidersHorizontal size={18} />
              </button>
            </div>

            <button
              type="button"
              className={`theme-switch ${theme}`}
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              aria-label={theme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro'}
            >
              <span className="theme-track-shine" aria-hidden="true" />
              <span className="theme-switch-thumb">
                <span className="theme-thumb-icon">
                  {theme === 'light' ? <Sun size={11} color="#FFFFFF" /> : <Moon size={11} color="#FFFFFF" />}
                </span>
              </span>
              <Sun size={11} className="theme-icon sun" />
              <Moon size={11} className="theme-icon moon" />
            </button>
          </div>
        </header>

        <div className="topbar-hairline" aria-hidden="true" />

        {tab === 'agenda' && (
          <button
            type="button"
            className={`live-activity glass-panel ${isUpcomingSoon ? 'live-soon' : ''}`}
            style={
              nextUpcoming
                ? {
                    borderColor: nextUpcoming.shift.color,
                    boxShadow: `0 10px 26px -12px ${nextUpcoming.shift.color}66, inset 0 1.5px 1px var(--glass-inset-top)`,
                  }
                : undefined
            }
            onClick={(e) => {
              if (!nextUpcoming) return;
              triggerRipple(e);
              setUpcomingPreviewOpen(true);
            }}
            disabled={!nextUpcoming}
          >
            {isUpcomingSoon && <span className="live-beam-sweep" aria-hidden="true" />}
            {nextUpcoming ? (
              <>
                {upcomingCoverUrl ? (
                  <img
                    src={upcomingCoverUrl}
                    alt="Capa do próximo evento"
                    className="live-cover-thumb"
                  />
                ) : (
                  <span className="live-dot" style={{ background: nextUpcoming.shift.color }} />
                )}
                <div className="live-copy">
                  <span className="live-eyebrow">PRÓXIMO EVENTO · {nextUpcoming.shift.name}</span>
                  <strong>{nextUpcoming.entry.title || nextUpcoming.shift.name}</strong>
                </div>
                <div className="live-badges tabular-nums">
                  <LiveCountdownBadge targetMs={nextUpcoming.eventDate.getTime()} />
                  {nextUpcoming.entry.alarm && (
                    <span className="live-alarm">
                      <Bell size={11} className="alarm-pulse-icon" />{' '}
                      {nextUpcoming.entry.alarmTime || nextUpcoming.entry.eventTime}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="live-empty">
                <Clock size={13} />
                <span>Nenhum evento próximo agendado</span>
              </div>
            )}
          </button>
        )}

        {tab !== 'shifts' && (
          <section className="month-toolbar compact">
            <button
              type="button"
              className="icon-button soft sm"
              onClick={() => moveMonth(-1)}
              aria-label="Mês anterior"
            >
              <ChevronLeft size={17} />
            </button>

            <button
              type="button"
              className="month-title-btn"
              onClick={() => setMonthPickerOpen(true)}
              title="Escolher mês e ano"
            >
              <span>{PT_MONTHS[cursor.getMonth()]}</span>
              <strong className="tabular-nums">{cursor.getFullYear()}</strong>
            </button>

            <button
              type="button"
              className="icon-button soft sm"
              onClick={() => moveMonth(1)}
              aria-label="Próximo mês"
            >
              <ChevronRight size={17} />
            </button>

            <button
              type="button"
              className={`icon-button soft sm ${activeTagFilter ? 'tag-filter-on' : ''}`}
              onClick={() => setTagFilterOpen((v) => !v)}
              aria-label="Filtrar por tag"
              title="Filtrar por tag"
            >
              <Tag size={14} />
            </button>

            <button
              type="button"
              className="today-button sm"
              onClick={(e) => {
                triggerRipple(e);
                jumpToToday();
              }}
            >
              Hoje
            </button>

            {tab === 'agenda' && (
              <button
                type="button"
                className={`batch-toggle-btn ${batchMode ? 'active' : ''}`}
                onClick={(e) => {
                  triggerRipple(e);
                  if (batchMode) {
                    setBatchMode(false);
                    setBatchSelectedDates([]);
                  } else {
                    setBatchMode(true);
                    setBatchSelectedDates([]);
                  }
                }}
              >
                <Copy size={13} /> {batchMode ? 'Sair' : 'Lote'}
              </button>
            )}
          </section>
        )}

        {(tagFilterOpen || activeTagObj) && tab !== 'shifts' && (
          <div className="tag-filter-strip">
            <button
              type="button"
              className={`tag-filter-pill ${!activeTagFilter ? 'active' : ''}`}
              onClick={() => {
                setActiveTagFilter(null);
                setTagFilterOpen(false);
              }}
            >
              Todos
            </button>
            {prefs.tags.map((t) => (
              <button
                type="button"
                key={t.id}
                className={`tag-filter-pill ${activeTagFilter === t.id ? 'active' : ''}`}
                style={{ borderColor: t.color }}
                onClick={() => {
                  setActiveTagFilter((curr) => (curr === t.id ? null : t.id));
                  setTagFilterOpen(false);
                }}
              >
                <i style={{ background: t.color }} /> {t.name}
              </button>
            ))}
          </div>
        )}

        <div className="main-stage">
          <AnimatePresence mode="wait" initial={false}>
            {tab === 'agenda' && (
              <motion.section
                key="tab-agenda"
                className="calendar-wrap glass-panel fit-calendar-card"
                initial={{ opacity: 0.7, x: tabDir * 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0.7, x: tabDir * -10 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                onTouchStart={onCalendarTouchStart}
                onTouchEnd={onCalendarTouchEnd}
              >
                <div className="week-row compact">
                  {WEEK_DAYS.map((day, idx) => (
                    <span key={day} className={idx === 0 || idx === 6 ? 'wk-end' : ''}>
                      {day}
                    </span>
                  ))}
                </div>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={monthPrefix}
                    className="calendar-grid fit-grid"
                    style={{ gridTemplateRows: `repeat(${rowCount}, minmax(0, 1fr))` }}
                    initial={{ opacity: 0.4, x: monthDir >= 0 ? 18 : -18 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0.4, x: monthDir >= 0 ? -18 : 18 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                  >
                    {monthDays.map((date, i) => {
                      const dateKey = date ? toLocalIso(date) : '';
                      const dayEntries = filteredEntries[dateKey] ?? EMPTY_ENTRIES;
                      const coverUrl = monthCovers[dateKey];
                      const isToday = Boolean(date) && dateKey === todayIso;
                      const isWeekend = i % 7 === 0 || i % 7 === 6;
                      const isBatchSelected = batchMode && batchSelectedDates.includes(dateKey);

                      const hasFutureAlarm = dayEntries.some((e) => {
                        if (!e.alarm) return false;
                        const s = shifts.find((sh) => sh.id === e.shiftId);
                        return isAlarmFuture(dateKey, e.alarmTime || e.eventTime || s?.start || '');
                      });
                      const hasAnyAlarm = dayEntries.some((e) => e.alarm);
                      const hasAudio = dayEntries.some((e) => getEntryAudios(e).length > 0);
                      const hasNotes = dayEntries.some((e) => Boolean(e.notes.trim()));
                      const hasChecklist = dayEntries.some((e) => getEntryChecklist(e).length > 0);
                      const hasPin = dayEntries.some((e) => Boolean(e.locationCoords || e.locationText?.trim()));

                      return (
                        <button
                          type="button"
                          key={`${dateKey}-${i}`}
                          className={`day-cell fit-cell ${!date ? 'empty' : ''} ${
                            isToday ? 'today' : ''
                          } ${isWeekend && date ? 'weekend' : ''} ${
                            coverUrl ? 'has-cover' : ''
                          } ${isBatchSelected ? 'batch-selected' : ''}`}
                          disabled={!date}
                          onClick={(e) => {
                            if (!date) return;
                            triggerRipple(e);
                            if (batchMode) toggleBatchDate(dateKey);
                            else setSelectedDate(dateKey);
                          }}
                        >
                          {isToday && todayPulseKey > 0 && (
                            <span key={todayPulseKey} className="today-locator-pulse" aria-hidden="true" />
                          )}

                          {coverUrl && (
                            <span className="day-cover-layer" aria-hidden="true">
                              <img src={coverUrl} alt="" loading="lazy" />
                              <span className="day-cover-glass" />
                            </span>
                          )}

                          {isBatchSelected && (
                            <span className="batch-day-check" aria-hidden="true">
                              <svg width="10" height="10" viewBox="0 0 16 16" fill="none">
                                <path
                                  d="M3.2 8.4L6.5 11.7L13 4.8"
                                  stroke="currentColor"
                                  strokeWidth="2.8"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  className="svg-check-draw"
                                />
                              </svg>
                            </span>
                          )}

                          <div className="day-cell-inner">
                            <div className="day-cell-head">
                              <div className="day-number tabular-nums">
                                {date?.getDate()}
                                {hasAnyAlarm && (
                                  <Bell
                                    size={9}
                                    className={hasFutureAlarm ? 'alarm-pulse-icon' : 'alarm-dim-icon'}
                                  />
                                )}
                              </div>
                              {(hasAudio || hasNotes || hasChecklist || hasPin) && !isBatchSelected && (
                                <div className="day-micro-dots" aria-hidden="true">
                                  {hasPin && <span className="mdot pin" />}
                                  {hasAudio && <span className="mdot audio" />}
                                  {hasNotes && <span className="mdot note" />}
                                  {hasChecklist && <span className="mdot chk" />}
                                </div>
                              )}
                            </div>

                            <div className="day-shifts">
                              {shifts.slice(0, 4).map((shift) => {
                                const entry = dayEntries.find((e) => e.shiftId === shift.id);
                                return (
                                  <div
                                    key={shift.id}
                                    className={`shift-line ${entry ? 'filled' : ''}`}
                                    style={shiftStyle(shift.color, theme)}
                                  >
                                    {entry && <b>{entry.title || shift.short}</b>}
                                  </div>
                                );
                              })}
                              {dayEntries
                                .filter((e) => !shifts.slice(0, 4).some((s) => s.id === e.shiftId))
                                .slice(0, 1)
                                .map((extraEntry) => {
                                  const extraShift = shifts.find((s) => s.id === extraEntry.shiftId);
                                  if (!extraShift) return null;
                                  return (
                                    <div
                                      key={extraShift.id}
                                      className="shift-line filled"
                                      style={shiftStyle(extraShift.color, theme)}
                                    >
                                      <b>{extraEntry.title || extraShift.short}</b>
                                    </div>
                                  );
                                })}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </motion.div>
                </AnimatePresence>
              </motion.section>
            )}

            {tab === 'finance' && (
              <motion.div
                key="tab-finance"
                className="zero-scroll-pane"
                initial={{ opacity: 0.7, x: tabDir * 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0.7, x: tabDir * -10 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
              >
                <FinanceView
                  monthDays={monthDays}
                  monthPrefix={monthPrefix}
                  prevMonthPrefix={prevMonthPrefix}
                  monthLabel={PT_MONTHS[cursor.getMonth()]}
                  yearNumber={cursor.getFullYear()}
                  entries={filteredEntries}
                  shifts={shifts}
                  monthTotal={monthTotal}
                  monthCosts={monthCosts}
                  prevMonthTotal={prevMonthTotal}
                  yearTotal={yearTotal}
                  monthlyGoal={prefs.monthlyGoals[monthPrefix] ?? 0}
                  privacyMode={prefs.privacyMode}
                  eventCounts={monthEventCounts}
                  theme={theme}
                  todayIso={todayIso}
                  onTogglePrivacy={() => updatePrefs({ privacyMode: !prefs.privacyMode })}
                  onSaveGoal={(prefix, goal) => {
                    updatePrefs({ monthlyGoals: { ...prefs.monthlyGoals, [prefix]: goal } });
                    showToast('Meta mensal salva');
                  }}
                  onUpdateDayValues={handleQuickUpdateValues}
                  onOpenFullDay={(d) => setSelectedDate(d)}
                />
              </motion.div>
            )}

            {tab === 'shifts' && (
              <motion.div
                key="tab-shifts"
                className="zero-scroll-pane"
                initial={{ opacity: 0.7, x: tabDir * 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0.7, x: tabDir * -10 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
              >
                <ShiftSettings
                  shifts={shifts}
                  theme={theme}
                  setShifts={commitShifts}
                  onOpenSettingsHub={() => setSettingsOpen(true)}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* BUG FIX DEFINITIVO: Troca pura em CSS GPU sem AnimatePresence mode="wait" (NUNCA some!) */}
        <div className="bottom-nav-dock">
          <div className="dock-stack-shell">
            <nav
              className={`bottom-nav dock-layer ${isBatchDockVisible ? 'is-hidden' : 'is-visible'}`}
              aria-label="Navegação principal"
              aria-hidden={isBatchDockVisible}
            >
              <div className="bottom-nav-inner">
                {navItems.map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      className={`nav-item ${active ? 'active' : ''}`}
                      tabIndex={isBatchDockVisible ? -1 : 0}
                      onClick={() => switchTab(item.id)}
                    >
                      {active && (
                        <motion.span
                          layoutId="nav-active-pill"
                          className="nav-active-pill"
                          transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                        />
                      )}
                      <span className="nav-item-content">
                        {item.icon}
                        <span>{item.label}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </nav>

            <div
              className={`bottom-nav batch-dock dock-layer ${isBatchDockVisible ? 'is-visible' : 'is-hidden'}`}
              aria-hidden={!isBatchDockVisible}
            >
              <div className="batch-dock-inner">
                <span className="batch-dock-count tabular-nums">
                  {batchSelectedDates.length}{' '}
                  {batchSelectedDates.length === 1 ? 'dia' : 'dias'}
                </span>
                <button
                  type="button"
                  className="primary-button sm batch-apply-btn"
                  disabled={!isBatchDockVisible || batchSelectedDates.length === 0}
                  onClick={() => setBatchPopupOpen(true)}
                >
                  Aplicar turnos
                </button>
                <button
                  type="button"
                  className="danger-glass-btn sm"
                  disabled={!isBatchDockVisible || batchSelectedDates.length === 0}
                  onClick={clearSelectedBatchDates}
                  aria-label="Limpar dias selecionados"
                >
                  <Trash2 size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button sm"
                  tabIndex={isBatchDockVisible ? 0 : -1}
                  onClick={() => {
                    setBatchMode(false);
                    setBatchSelectedDates([]);
                  }}
                  aria-label="Cancelar edição em lote"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Modais e Pop-ups */}
        <AnimatePresence>
          {selectedDate && (
            <DayModal
              key={selectedDate}
              date={selectedDate}
              entries={selectedDayEntries}
              shifts={shifts}
              tags={prefs.tags}
              theme={theme}
              privacyMode={prefs.privacyMode}
              onClose={() => setSelectedDate(null)}
              onSave={(list, newShift) => {
                commitEntries(selectedDate, list, newShift);
                setSelectedDate(null);
                showToast(newShift ? 'Novo turno e dia salvos' : 'Dia salvo no aparelho');
              }}
              onClearShiftWithUndo={handleClearShiftWithUndo}
              onDuplicateEntry={handleDuplicateEntry}
              onCreateRecurrence={handleCreateRecurrence}
              onCreateTag={handleCreateTag}
              onOpenAlarmPermissions={() => setAlarmPermOpen(true)}
              onNotify={(msg) => showToast(msg)}
            />
          )}
        </AnimatePresence>

        <UpcomingPreviewModal
          event={upcomingPreviewOpen ? nextUpcoming : null}
          theme={theme}
          onClose={() => setUpcomingPreviewOpen(false)}
          onNotify={(msg) => showToast(msg)}
        />

        <BatchEditModal
          open={batchPopupOpen}
          selectedDatesCount={batchSelectedDates.length}
          shifts={shifts}
          theme={theme}
          onClose={() => setBatchPopupOpen(false)}
          onApply={(payload) => void applyBatchToSelectedDates(payload)}
        />

        <GlobalSearchPopup
          open={searchOpen}
          entries={entries}
          shifts={shifts}
          prefs={prefs}
          theme={theme}
          onClose={() => setSearchOpen(false)}
          onSelectDate={jumpToDate}
        />

        <MonthYearPickerPopup
          open={monthPickerOpen}
          cursor={cursor}
          onClose={() => setMonthPickerOpen(false)}
          onPick={(y, m) => setCursor(new Date(y, m, 1))}
        />

        <WeeklySummaryPopup
          open={weeklyOpen}
          entries={entries}
          shifts={shifts}
          privacyMode={prefs.privacyMode}
          theme={theme}
          onClose={() => setWeeklyOpen(false)}
          onSelectDate={jumpToDate}
        />

        <MonthNotesPopup
          open={monthNotesOpen}
          monthPrefix={monthPrefix}
          monthTitle={`${PT_MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}`}
          value={prefs.monthNotes[monthPrefix] ?? ''}
          onSave={(prefix, text) => {
            updatePrefs({ monthNotes: { ...prefs.monthNotes, [prefix]: text } });
            showToast('Notas do mês salvas');
          }}
          onClose={() => setMonthNotesOpen(false)}
        />

        <AppSettingsPopup
          open={settingsOpen}
          prefs={prefs}
          onUpdatePrefs={updatePrefs}
          onOpenCloudBackup={() => setCloudBackupOpen(true)}
          onOpenAlarmPermissions={() => setAlarmPermOpen(true)}
          onCleanOldMedia={handleCleanOldMedia}
          onNotify={(msg) => showToast(msg)}
          onClose={() => setSettingsOpen(false)}
        />

        <CloudBackupPopup
          open={cloudBackupOpen}
          prefs={prefs}
          action={cloudAction}
          onGoogleSignIn={handleGoogleSignIn}
          onCancelSignIn={handleCancelGoogleSignIn}
          onGoogleSignOut={handleGoogleSignOut}
          onBackupNowCloud={() => runCloudBackup(false)}
          onRestoreLatestCloud={handleRestoreLatestCloud}
          onToggleAutoBackup={handleToggleAutoBackup}
          onExportFullLocal={exportFullBackupLocal}
          onExportLightLocal={exportLightBackupLocal}
          onImportLocal={importBackupLocal}
          onClose={() => setCloudBackupOpen(false)}
        />

        <BackupResultPopup info={backupResult} onClose={() => setBackupResult(null)} />

        <AlarmPermissionsPopup open={alarmPermOpen} onClose={() => setAlarmPermOpen(false)} />

        <div className="toast-dock">
          <AnimatePresence>
            {toast && (
              <motion.div
                key={toast.id}
                className={`toast ${toast.undoSnapshot ? 'has-undo' : ''}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.16 }}
              >
                <div className="toast-row">
                  <Check size={14} />
                  <span>{toast.message}</span>
                  {toast.undoSnapshot && (
                    <button type="button" className="toast-undo-btn" onClick={handleUndoToast}>
                      <RotateCcw size={12} /> Desfazer
                    </button>
                  )}
                </div>
                <span
                  className="toast-progress-bar"
                  style={{ animationDuration: `${toast.durationMs}ms` }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}

export default App;
