import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bell,
  Camera,
  Check,
  CheckSquare,
  ChevronLeft,
  CopyPlus,
  ExternalLink,
  ImagePlus,
  MapPin,
  Mic,
  Palette,
  Pencil,
  Play,
  Plus,
  Repeat,
  Save,
  Share2,
  ShieldAlert,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  APP_NAME,
  AudioNote,
  ChecklistItem,
  Entry,
  MAX_AUDIOS_PER_SHIFT,
  MAX_PHOTOS_PER_SHIFT,
  PALETTES,
  PaymentStatus,
  Shift,
  TagItem,
  ThemeMode,
  buildGoogleMapsUrl,
  detectTimeConflicts,
  formatMoney,
  getEntryAudios,
  getEntryChecklist,
  getEntryImageKeys,
  getEntryTags,
  hasEntryContent,
  isAlarmFuture,
  makeShortName,
  normalizeHex,
  paymentStatusLabel,
  shiftStyle,
  subtractMinutesFromTime,
  timeToMinutes,
} from '../types';
import {
  deleteAudio,
  deleteImage,
  loadImageBlob,
  loadImageUrl,
  makeMediaKey,
  revokeIfBlobUrl,
  saveAudioOriginal,
  saveImageOriginal,
} from '../storage';
import {
  downloadMediaToDevice,
  getAlarmPermissionsStatus,
  isNativeAndroidApp,
} from '../nativeAlarm';
import { useBackHandler } from '../backStack';
import { Lightbox } from './Lightbox';
import { AudioPlayerPopup, AudioRecorderPopup } from './AudioManager';
import { LiquidTimePicker } from './LiquidTimePicker';
import { ShiftIcon } from './ShiftIcon';
import { LocationMapModal } from './LocationMapModal';

export type RecurrenceFrequency = 'daily' | 'weekly' | 'biweekly' | 'monthly';

type DayModalProps = {
  date: string;
  entries: Entry[];
  shifts: Shift[];
  tags: TagItem[];
  theme: ThemeMode;
  privacyMode: boolean;
  onClose: () => void;
  onSave: (entries: Entry[], newShift?: Shift) => void;
  onClearShiftWithUndo: (date: string, shiftId: string, entry: Entry) => void;
  onDuplicateEntry: (sourceDate: string, targetDate: string, entry: Entry) => void;
  onCreateRecurrence: (
    sourceDate: string,
    entry: Entry,
    frequency: RecurrenceFrequency,
    count: number
  ) => void;
  onCreateTag: (name: string, color: string) => TagItem;
  onOpenAlarmPermissions: () => void;
  onNotify: (msg: string) => void;
};

type NewShiftDraft = {
  id: string;
  name: string;
  short: string;
  color: string;
  start: string;
  end: string;
};

const ALARM_OFFSETS = [
  { label: 'Na hora', mins: 0 },
  { label: '-15m', mins: 15 },
  { label: '-30m', mins: 30 },
  { label: '-1h', mins: 60 },
  { label: '-2h', mins: 120 },
];

export function DayModal({
  date,
  entries,
  shifts,
  tags,
  theme,
  privacyMode,
  onClose,
  onSave,
  onClearShiftWithUndo,
  onDuplicateEntry,
  onCreateRecurrence,
  onCreateTag,
  onOpenAlarmPermissions,
  onNotify,
}: DayModalProps) {
  const [draft, setDraft] = useState<Entry[]>(() => entries);
  const [mode, setMode] = useState<'preview' | 'edit' | 'create-shift'>('preview');
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [newShiftDraft, setNewShiftDraft] = useState<NewShiftDraft | null>(null);
  const [colorPopupOpen, setColorPopupOpen] = useState(false);
  const [mapPopupOpen, setMapPopupOpen] = useState(false);
  const [savingMorph, setSavingMorph] = useState(false);
  const [shakeNewName, setShakeNewName] = useState(false);
  const [needsAlarmPermBanner, setNeedsAlarmPermBanner] = useState(false);

  const [checklistPopupOpen, setChecklistPopupOpen] = useState(false);
  const [newCheckText, setNewCheckText] = useState('');
  const [tagsPopupOpen, setTagsPopupOpen] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState('#47B881');

  const [dupTargetEntry, setDupTargetEntry] = useState<Entry | null>(null);
  const [dupDate, setDupDate] = useState(date);

  const [recurTargetEntry, setRecurTargetEntry] = useState<Entry | null>(null);
  const [recurFreq, setRecurFreq] = useState<RecurrenceFrequency>('weekly');
  const [recurCount, setRecurCount] = useState(4);

  const [imageMap, setImageMap] = useState<Record<string, string>>({});
  const imageMapRef = useRef<Record<string, string>>({});

  const [lightboxState, setLightboxState] = useState<{
    open: boolean;
    keys: string[];
    images: string[];
    index: number;
    title: string;
  }>({ open: false, keys: [], images: [], index: 0, title: 'Foto' });

  const [recorderTarget, setRecorderTarget] = useState<{ shiftId: string; shiftName: string } | null>(null);
  const [playerTarget, setPlayerTarget] = useState<{
    shiftId: string;
    shiftName: string;
    initialIndex: number;
  } | null>(null);

  useBackHandler(colorPopupOpen, () => setColorPopupOpen(false));
  useBackHandler(checklistPopupOpen, () => setChecklistPopupOpen(false));
  useBackHandler(tagsPopupOpen, () => setTagsPopupOpen(false));
  useBackHandler(Boolean(dupTargetEntry), () => setDupTargetEntry(null));
  useBackHandler(Boolean(recurTargetEntry), () => setRecurTargetEntry(null));

  const hasSubModalOpen =
    colorPopupOpen ||
    mapPopupOpen ||
    checklistPopupOpen ||
    tagsPopupOpen ||
    Boolean(dupTargetEntry) ||
    Boolean(recurTargetEntry) ||
    lightboxState.open ||
    Boolean(recorderTarget) ||
    Boolean(playerTarget);

  useBackHandler(!hasSubModalOpen, () => {
    if (mode === 'create-shift') cancelCreateShift();
    else if (mode === 'edit') setMode('preview');
    else onClose();
  });

  const dateLabel = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(`${date}T12:00:00`));

  useEffect(() => {
    let active = true;
    const missingKeys: string[] = [];
    draft.forEach((entry) => {
      getEntryImageKeys(entry).forEach((k) => {
        if (!imageMapRef.current[k] && !missingKeys.includes(k)) missingKeys.push(k);
      });
    });
    if (missingKeys.length === 0) return;

    void Promise.all(missingKeys.map(async (k) => [k, await loadImageUrl(k)] as const)).then(
      (loaded) => {
        if (!active) {
          loaded.forEach(([, u]) => revokeIfBlobUrl(u));
          return;
        }
        const additions: Record<string, string> = {};
        let count = 0;
        loaded.forEach(([k, u]) => {
          if (u && !imageMapRef.current[k]) {
            additions[k] = u;
            count++;
          } else if (u) revokeIfBlobUrl(u);
        });
        if (count > 0) {
          setImageMap((prev) => {
            const merged = { ...prev, ...additions };
            imageMapRef.current = merged;
            return merged;
          });
        }
      }
    );

    return () => {
      active = false;
    };
  }, [draft]);

  useEffect(() => {
    return () => {
      Object.values(imageMapRef.current).forEach((oldUrl) => revokeIfBlobUrl(oldUrl));
      imageMapRef.current = {};
    };
  }, []);

  const totalGross = draft.reduce((sum, entry) => sum + Number(entry.value || 0), 0);
  const totalCosts = draft.reduce((sum, entry) => sum + Number(entry.cost || 0), 0);
  const totalNet = totalGross - totalCosts;

  const conflictWarnings = useMemo(() => detectTimeConflicts(draft, shifts), [draft, shifts]);

  function patchEntry(shiftId: string, value: Partial<Entry>, fallbackStart = '09:00') {
    setDraft((prev) => {
      const current = prev.find((entry) => entry.shiftId === shiftId);
      if (current) {
        return prev.map((entry) => (entry.shiftId === shiftId ? { ...entry, ...value } : entry));
      }
      const shift = shifts.find((item) => item.id === shiftId);
      return [
        ...prev,
        {
          id: `${date}-${shiftId}`,
          shiftId,
          title: '',
          notes: '',
          locationText: '',
          value: 0,
          cost: 0,
          paymentStatus: 'paid',
          eventTime: shift?.start ?? fallbackStart,
          alarmTime: '',
          alarm: false,
          images: [],
          audios: [],
          checklist: [],
          tags: [],
          ...value,
        },
      ];
    });
  }

  function clearShiftEntry(shiftId: string) {
    const entry = draft.find((item) => item.shiftId === shiftId);
    setDraft((prev) => prev.filter((item) => item.shiftId !== shiftId));
    if (entry && hasEntryContent(entry)) {
      onClearShiftWithUndo(date, shiftId, entry);
    }
    setMode('preview');
  }

  async function addOriginalImages(shiftId: string, fileList: FileList | null, fallbackStart = '09:00') {
    if (!fileList || fileList.length === 0) return;
    const entry = draft.find((e) => e.shiftId === shiftId);
    const existingKeys = getEntryImageKeys(entry);
    const remainingSlots = MAX_PHOTOS_PER_SHIFT - existingKeys.length;
    if (remainingSlots <= 0) return;

    const toAdd = Array.from(fileList).slice(0, remainingSlots);
    const newKeys: string[] = [];
    const newUrls: Record<string, string> = {};

    for (const file of toAdd) {
      const key = makeMediaKey('img', date, shiftId);
      newUrls[key] = URL.createObjectURL(file);
      newKeys.push(key);
      await saveImageOriginal(key, file);
    }

    const mergedMap = { ...imageMapRef.current, ...newUrls };
    imageMapRef.current = mergedMap;
    setImageMap(mergedMap);

    const combined = [...existingKeys, ...newKeys].slice(0, MAX_PHOTOS_PER_SHIFT);
    patchEntry(shiftId, { images: combined, image: combined[0] }, fallbackStart);
  }

  function removeOneImage(shiftId: string, keyToRemove: string) {
    const entry = draft.find((e) => e.shiftId === shiftId);
    const remaining = getEntryImageKeys(entry).filter((k) => k !== keyToRemove);
    void deleteImage(keyToRemove);
    revokeIfBlobUrl(imageMapRef.current[keyToRemove]);
    const copy = { ...imageMapRef.current };
    delete copy[keyToRemove];
    imageMapRef.current = copy;
    setImageMap(copy);
    patchEntry(shiftId, { images: remaining, image: remaining[0] });
  }

  function setAsCoverImage(shiftId: string, keyToPromote: string) {
    const entry = draft.find((e) => e.shiftId === shiftId);
    const list = getEntryImageKeys(entry);
    if (list[0] === keyToPromote) return;
    const reordered = [keyToPromote, ...list.filter((k) => k !== keyToPromote)];
    patchEntry(shiftId, { images: reordered, image: reordered[0] });
    onNotify('Foto definida como capa do dia');
  }

  async function handleSaveRecordedAudio(
    shiftId: string,
    blob: Blob,
    durationSec: number,
    peaks: number[]
  ) {
    const entry = draft.find((e) => e.shiftId === shiftId);
    const existing = getEntryAudios(entry);
    if (existing.length >= MAX_AUDIOS_PER_SHIFT) return;

    const key = makeMediaKey('aud', date, shiftId);
    await saveAudioOriginal(key, blob);
    const note: AudioNote = {
      id: `aud-${Date.now()}`,
      key,
      duration: durationSec,
      createdAt: Date.now(),
      peaks,
      mimeType: blob.type || 'audio/mp4',
    };
    const nextAudios = [...existing, note].slice(0, MAX_AUDIOS_PER_SHIFT);
    const shift = shifts.find((s) => s.id === shiftId);
    patchEntry(shiftId, { audios: nextAudios }, shift?.start ?? '09:00');
    setRecorderTarget(null);
  }

  function handleDeleteAudio(shiftId: string, audioId: string) {
    const entry = draft.find((e) => e.shiftId === shiftId);
    if (!entry) return;
    const existing = getEntryAudios(entry);
    const target = existing.find((a) => a.id === audioId);
    if (target) void deleteAudio(target.key);
    patchEntry(shiftId, { audios: existing.filter((a) => a.id !== audioId) });
  }

  function handleRenameAudio(shiftId: string, audioId: string, label: string) {
    const entry = draft.find((e) => e.shiftId === shiftId);
    if (!entry) return;
    const updated = getEntryAudios(entry).map((a) =>
      a.id === audioId ? { ...a, label: label || undefined } : a
    );
    patchEntry(shiftId, { audios: updated });
  }

  function openGalleryForShift(shiftId: string, startIdx = 0) {
    const entry = draft.find((e) => e.shiftId === shiftId);
    const allKeys = getEntryImageKeys(entry);
    const validPairs: { key: string; url: string }[] = [];
    allKeys.forEach((k) => {
      if (imageMap[k]) validPairs.push({ key: k, url: imageMap[k] });
    });
    if (validPairs.length === 0) return;
    setLightboxState({
      open: true,
      keys: validPairs.map((p) => p.key),
      images: validPairs.map((p) => p.url),
      index: Math.min(startIdx, validPairs.length - 1),
      title: entry?.title || 'Foto',
    });
  }

  async function handleDownloadLightboxPhoto(idx: number) {
    const key = lightboxState.keys[idx];
    if (!key) return;
    const blob = await loadImageBlob(key);
    if (!blob) {
      onNotify('Erro ao ler imagem para download');
      return;
    }
    const res = await downloadMediaToDevice(
      blob,
      `SmartAgenda_${lightboxState.title}_${idx + 1}`,
      'image'
    );
    if (res.saved) onNotify(`Foto salva: ${res.fileName}`);
  }

  async function checkAlarmPermissionsIfNeeded() {
    if (!isNativeAndroidApp()) return;
    const status = await getAlarmPermissionsStatus();
    if (!status.canDrawOverlays || !status.canScheduleExactAlarms || !status.canUseFullScreenIntent) {
      setNeedsAlarmPermBanner(true);
    } else {
      setNeedsAlarmPermBanner(false);
    }
  }

  function openEditor(shiftId: string) {
    setNewShiftDraft(null);
    setEditingShiftId(shiftId);
    setMode('edit');
  }

  function openCreateNewShift() {
    const newId = `turno-${Date.now()}`;
    const defaultColor = PALETTES[shifts.length % PALETTES.length];
    setNewShiftDraft({
      id: newId,
      name: '',
      short: '',
      color: defaultColor,
      start: '09:00',
      end: '17:00',
    });
    setEditingShiftId(newId);
    setMode('create-shift');
  }

  function cancelCreateShift() {
    if (newShiftDraft) {
      setDraft((prev) => prev.filter((item) => item.shiftId !== newShiftDraft.id));
    }
    setNewShiftDraft(null);
    setEditingShiftId(null);
    setColorPopupOpen(false);
    setMode('preview');
  }

  function handleSaveModal() {
    if (mode === 'create-shift' && newShiftDraft) {
      const entryForNew = draft.find((e) => e.shiftId === newShiftDraft.id);
      const customName = newShiftDraft.name.trim() || entryForNew?.title.trim() || '';
      if (!customName && !hasEntryContent(entryForNew)) {
        setShakeNewName(true);
        window.setTimeout(() => setShakeNewName(false), 380);
        return;
      }
      const finalName = customName || 'Turno Extra';
      const createdShift: Shift = {
        id: newShiftDraft.id,
        name: finalName,
        short: newShiftDraft.short.trim() || makeShortName(finalName),
        color: normalizeHex(newShiftDraft.color),
        icon: 'star',
        start: entryForNew?.eventTime || newShiftDraft.start || '09:00',
        end: newShiftDraft.end || '17:00',
      };
      setSavingMorph(true);
      window.setTimeout(() => {
        setSavingMorph(false);
        onSave(draft, createdShift);
      }, 180);
      return;
    }

    setSavingMorph(true);
    window.setTimeout(() => {
      setSavingMorph(false);
      onSave(draft);
    }, 180);
  }

  async function shareEntrySummary(shift: Shift, entry: Entry) {
    const lines = [
      `📅 *${entry.title || shift.name}*`,
      `🗓️ ${dateLabel} · ${shift.name} às ${entry.eventTime || shift.start}`,
      entry.locationText?.trim() ? `📍 Local: ${entry.locationText.trim()}` : '',
      entry.locationCoords
        ? `🗺️ Mapa: ${buildGoogleMapsUrl(entry.locationCoords, entry.locationText)}`
        : '',
      entry.alarm ? `⏰ Alarme: ${entry.alarmTime || entry.eventTime || shift.start}` : '',
      entry.notes.trim() ? `📝 ${entry.notes.trim()}` : '',
      `— ${APP_NAME} (ET Tutoriais)`,
    ].filter(Boolean);
    const text = lines.join('\n');
    try {
      if (navigator.share) {
        await navigator.share({ title: entry.title || shift.name, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        onNotify('Resumo do evento copiado');
      }
    } catch {
      // cancelado
    }
  }

  const filledShifts = useMemo(() => {
    return shifts
      .filter((shift) => draft.some((entry) => entry.shiftId === shift.id && hasEntryContent(entry)))
      .sort((a, b) => {
        const ea = draft.find((e) => e.shiftId === a.id);
        const eb = draft.find((e) => e.shiftId === b.id);
        return timeToMinutes(ea?.eventTime || a.start) - timeToMinutes(eb?.eventTime || b.start);
      });
  }, [shifts, draft]);

  const emptyShifts = shifts.filter(
    (shift) =>
      !draft.some((entry) => entry.shiftId === shift.id && hasEntryContent(entry)) &&
      shift.name.trim().toLowerCase() !== 'novo turno'
  );

  const activeShift: Shift | null =
    mode === 'create-shift' && newShiftDraft
      ? {
          id: newShiftDraft.id,
          name: newShiftDraft.name || 'Novo turno',
          short: newShiftDraft.short || makeShortName(newShiftDraft.name || 'Novo'),
          color: normalizeHex(newShiftDraft.color),
          icon: 'star',
          start: newShiftDraft.start,
          end: newShiftDraft.end,
        }
      : shifts.find((s) => s.id === editingShiftId) ?? null;

  const activeEntry = activeShift ? draft.find((e) => e.shiftId === activeShift.id) : undefined;
  const activeImageKeys = getEntryImageKeys(activeEntry);
  const activeAudios = getEntryAudios(activeEntry);
  const activeChecklist = getEntryChecklist(activeEntry);
  const activeTagIds = getEntryTags(activeEntry);

  const playerEntry = playerTarget
    ? draft.find((e) => e.shiftId === playerTarget.shiftId)
    : undefined;
  const playerAudios = getEntryAudios(playerEntry);

  function addChecklistItem() {
    if (!activeShift || !newCheckText.trim()) return;
    const item: ChecklistItem = {
      id: `chk-${Date.now()}`,
      text: newCheckText.trim(),
      done: false,
    };
    patchEntry(activeShift.id, { checklist: [...activeChecklist, item] }, activeShift.start);
    setNewCheckText('');
  }

  function toggleChecklistItem(itemId: string) {
    if (!activeShift) return;
    const next = activeChecklist.map((c) => (c.id === itemId ? { ...c, done: !c.done } : c));
    patchEntry(activeShift.id, { checklist: next }, activeShift.start);
  }

  function removeChecklistItem(itemId: string) {
    if (!activeShift) return;
    patchEntry(
      activeShift.id,
      { checklist: activeChecklist.filter((c) => c.id !== itemId) },
      activeShift.start
    );
  }

  function toggleEntryTag(tagId: string) {
    if (!activeShift) return;
    const next = activeTagIds.includes(tagId)
      ? activeTagIds.filter((id) => id !== tagId)
      : [...activeTagIds, tagId];
    patchEntry(activeShift.id, { tags: next }, activeShift.start);
  }

  return (
    <>
      <motion.div
        className="modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14 }}
        onClick={onClose}
      >
        <motion.div
          className="day-modal glass-panel"
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 8 }}
          transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
        >
          {mode === 'preview' ? (
            <div className="modal-flex-shell">
              <header className="modal-header">
                <div>
                  <span className="eyebrow">FICHA DO DIA</span>
                  <h2>{dateLabel}</h2>
                </div>
                <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar">
                  <X size={20} />
                </button>
              </header>

              <div className="day-total">
                <div>
                  <span>Total do dia</span>
                  {totalCosts > 0 && (
                    <small className="day-net-sub tabular-nums">
                      Custos: {formatMoney(totalCosts, privacyMode)} · Líq:{' '}
                      <b>{formatMoney(totalNet, privacyMode)}</b>
                    </small>
                  )}
                </div>
                <strong className="tabular-nums">{formatMoney(totalGross, privacyMode)}</strong>
              </div>

              {conflictWarnings.length > 0 && (
                <div className="conflict-banner">
                  <AlertTriangle size={14} />
                  <span>{conflictWarnings[0]}</span>
                </div>
              )}

              <div className="modal-body-fit">
                <div className={`preview-list ${filledShifts.length > 1 ? 'has-timeline' : ''}`}>
                  {filledShifts.length > 0 ? (
                    filledShifts.map((shift, idx) => {
                      const entry = draft.find((item) => item.shiftId === shift.id)!;
                      const imgKeys = getEntryImageKeys(entry);
                      const coverUrl = imgKeys[0] ? imageMap[imgKeys[0]] : undefined;
                      const extraPhotos = Math.max(0, imgKeys.length - 1);
                      const audios = getEntryAudios(entry);
                      const checklist = getEntryChecklist(entry);
                      const doneChk = checklist.filter((c) => c.done).length;
                      const entryTagObjs = getEntryTags(entry)
                        .map((id) => tags.find((t) => t.id === id))
                        .filter((t): t is TagItem => Boolean(t));
                      const alarmTime = entry.alarmTime || entry.eventTime || shift.start;
                      const alarmFuture = entry.alarm && isAlarmFuture(date, alarmTime);
                      const hasLoc = Boolean(entry.locationText?.trim() || entry.locationCoords);

                      return (
                        <div key={shift.id} className="timeline-item-wrap">
                          {filledShifts.length > 1 && (
                            <div className="timeline-rail" aria-hidden="true">
                              <span className="timeline-node" style={{ background: shift.color }} />
                              {idx < filledShifts.length - 1 && <span className="timeline-wire" />}
                            </div>
                          )}

                          <div
                            role="button"
                            tabIndex={0}
                            className="preview-card"
                            style={shiftStyle(shift.color, theme)}
                            onClick={() => openEditor(shift.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') openEditor(shift.id);
                            }}
                          >
                            <div className="preview-accent" />
                            <div className="preview-content">
                              {coverUrl ? (
                                <button
                                  type="button"
                                  className={`preview-image-btn ${extraPhotos > 0 ? 'has-stack' : ''}`}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    openGalleryForShift(shift.id, 0);
                                  }}
                                  aria-label={`Abrir ${imgKeys.length} fotos`}
                                >
                                  {extraPhotos > 0 && <span className="photo-stack-back" aria-hidden="true" />}
                                  <img className="preview-image" src={coverUrl} alt="Capa do evento" />
                                  {extraPhotos > 0 && (
                                    <span className="photo-stack-badge tabular-nums">+{extraPhotos}</span>
                                  )}
                                </button>
                              ) : (
                                <div className="preview-image empty-thumb">
                                  <ShiftIcon icon={shift.icon} size={18} />
                                </div>
                              )}
                              <div className="preview-copy">
                                <div className="preview-shift-row">
                                  <span className="preview-shift tabular-nums">
                                    {shift.name} · {entry.eventTime || shift.start}
                                  </span>
                                  <span className={`pay-badge status-${entry.paymentStatus ?? 'paid'}`}>
                                    {paymentStatusLabel(entry.paymentStatus)}
                                  </span>
                                  <button
                                    type="button"
                                    className="mic-inline-btn"
                                    title="Gravar nota de áudio"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      setRecorderTarget({ shiftId: shift.id, shiftName: shift.name });
                                    }}
                                  >
                                    <Mic size={11} />
                                  </button>
                                </div>
                                <strong>{entry.title || 'Sem nome'}</strong>

                                {hasLoc && (
                                  <div className="preview-loc-line">
                                    <MapPin size={10} color="#EA4335" />
                                    <span>
                                      {entry.locationText?.trim() || 'Pin marcado no mapa'}
                                    </span>
                                    <a
                                      href={buildGoogleMapsUrl(entry.locationCoords, entry.locationText)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(ev) => ev.stopPropagation()}
                                      className="preview-maps-mini"
                                      title="Abrir no Google Maps"
                                    >
                                      <ExternalLink size={10} />
                                    </a>
                                  </div>
                                )}

                                {entry.notes && (
                                  <p className="preview-notes-text">
                                    {entry.notes}
                                  </p>
                                )}

                                {entryTagObjs.length > 0 && (
                                  <div className="preview-tags-row">
                                    {entryTagObjs.map((t) => (
                                      <span
                                        key={t.id}
                                        className="tag-pill"
                                        style={{ borderColor: t.color, color: t.color }}
                                      >
                                        {t.name}
                                      </span>
                                    ))}
                                  </div>
                                )}

                                <div className="preview-meta tabular-nums">
                                  {entry.alarm && (
                                    <span className={`alarm-badge ${alarmFuture ? 'future' : 'past'}`}>
                                      <Bell
                                        size={12}
                                        className={alarmFuture ? 'alarm-pulse-icon' : 'alarm-dim-icon'}
                                      />{' '}
                                      {alarmTime}
                                    </span>
                                  )}
                                  <b>{formatMoney(entry.value, privacyMode)}</b>
                                  {checklist.length > 0 && (
                                    <span className="checklist-mini-badge">
                                      ✓ {doneChk}/{checklist.length}
                                    </span>
                                  )}
                                  {audios.length > 0 && (
                                    <button
                                      type="button"
                                      className="audio-mini-pill"
                                      onClick={(ev) => {
                                        ev.stopPropagation();
                                        setPlayerTarget({
                                          shiftId: shift.id,
                                          shiftName: shift.name,
                                          initialIndex: 0,
                                        });
                                      }}
                                    >
                                      <Play size={10} fill="currentColor" /> {audios.length}
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="preview-side-actions">
                                <button
                                  type="button"
                                  className="mini-action-btn"
                                  title="Compartilhar resumo"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    void shareEntrySummary(shift, entry);
                                  }}
                                >
                                  <Share2 size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="mini-action-btn"
                                  title="Duplicar para outra data"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setDupDate(date);
                                    setDupTargetEntry(entry);
                                  }}
                                >
                                  <CopyPlus size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="mini-action-btn"
                                  title="Repetir evento (recorrência)"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setRecurTargetEntry(entry);
                                  }}
                                >
                                  <Repeat size={13} />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="empty-preview illustrated">
                      <div className="empty-glass-orb">
                        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <rect x="3" y="5" width="18" height="16" rx="4" />
                          <line x1="3" y1="10" x2="21" y2="10" />
                          <line x1="8" y1="3" x2="8" y2="7" strokeLinecap="round" />
                          <line x1="16" y1="3" x2="16" y2="7" strokeLinecap="round" />
                          <path d="M9.5 15L11.2 16.7L14.8 13.3" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </div>
                      <strong>Dia livre</strong>
                      <span>Toque em um turno abaixo para agendar seu evento.</span>
                    </div>
                  )}

                  <div className="compact-empty-grid">
                    {emptyShifts.map((shift) => (
                      <button
                        type="button"
                        key={shift.id}
                        className="compact-add"
                        style={shiftStyle(shift.color, theme)}
                        onClick={() => openEditor(shift.id)}
                      >
                        <span className="slot-color" />
                        <span className="compact-add-text">
                          <strong className="inline-flex items-center gap-1">
                            <ShiftIcon icon={shift.icon} size={11} /> {shift.name}
                          </strong>
                          <small className="tabular-nums">
                            {shift.start}–{shift.end}
                          </small>
                        </span>
                        <Plus size={15} />
                      </button>
                    ))}

                    <button
                      type="button"
                      className="compact-add new-shift-trigger"
                      onClick={openCreateNewShift}
                    >
                      <span className="slot-color new-shift-swatch" />
                      <span className="compact-add-text">
                        <strong>+ Novo turno</strong>
                        <small>Qualquer cor</small>
                      </span>
                      <Plus size={15} />
                    </button>
                  </div>
                </div>
              </div>

              <footer className="modal-footer sticky-footer">
                <button type="button" className="secondary-button" onClick={onClose}>
                  Fechar
                </button>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    const target = filledShifts[0]?.id ?? emptyShifts[0]?.id ?? shifts[0]?.id;
                    if (target) openEditor(target);
                  }}
                >
                  <Pencil size={15} /> Editar dia
                </button>
              </footer>
            </div>
          ) : (
            <div className="modal-flex-shell">
              <header className="modal-header compact-head">
                <div>
                  <button
                    type="button"
                    className="back-link"
                    onClick={() => {
                      if (mode === 'create-shift') cancelCreateShift();
                      else setMode('preview');
                    }}
                  >
                    <ChevronLeft size={14} /> Prévia · {dateLabel}
                  </button>
                  <div className="edit-title-row">
                    <h2>{mode === 'create-shift' ? 'Novo Turno' : activeShift?.name}</h2>
                    {activeShift && (
                      <button
                        type="button"
                        className="mic-header-btn"
                        title={`Gravar áudio (${activeAudios.length}/${MAX_AUDIOS_PER_SHIFT})`}
                        onClick={() =>
                          setRecorderTarget({
                            shiftId: activeShift.id,
                            shiftName: activeShift.name,
                          })
                        }
                      >
                        <Mic size={13} />
                        <span className="tabular-nums">
                          {activeAudios.length}/{MAX_AUDIOS_PER_SHIFT}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
                <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar">
                  <X size={19} />
                </button>
              </header>

              {mode === 'edit' && (
                <div className="quick-shift-switcher">
                  {shifts
                    .filter((s) => s.name.trim().toLowerCase() !== 'novo turno')
                    .map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        style={shiftStyle(s.color, theme)}
                        className={`quick-shift-chip ${editingShiftId === s.id ? 'active' : ''}`}
                        onClick={() => setEditingShiftId(s.id)}
                      >
                        <ShiftIcon icon={s.icon} size={11} />
                        {s.name}
                      </button>
                    ))}
                </div>
              )}

              <div className="modal-body-fit">
                {activeShift && (
                  <div className="editor-slot compact-editor" style={shiftStyle(activeShift.color, theme)}>
                    {mode === 'create-shift' && newShiftDraft && (
                      <div className={`new-shift-inline-bar ${shakeNewName ? 'ios-shake' : ''}`}>
                        <input
                          className="compact-input"
                          value={newShiftDraft.name}
                          onChange={(e) =>
                            setNewShiftDraft({ ...newShiftDraft, name: e.target.value })
                          }
                          placeholder="Nome do turno (ex: Extra)"
                        />
                        <button
                          type="button"
                          className="color-trigger-pill"
                          onClick={() => setColorPopupOpen(true)}
                        >
                          <span
                            className="color-dot-preview"
                            style={{ background: normalizeHex(newShiftDraft.color) }}
                          />
                          <Palette size={14} /> Cor
                        </button>
                      </div>
                    )}

                    <div className="slot-heading compact">
                      <span className="slot-color" />
                      <div className="slot-heading-meta">
                        <strong className="inline-flex items-center gap-1">
                          <ShiftIcon icon={activeShift.icon} size={13} /> {activeShift.name}
                        </strong>
                        <small className="tabular-nums">
                          {activeShift.start} — {activeShift.end}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="mic-inline-btn labeled"
                        onClick={() =>
                          setRecorderTarget({
                            shiftId: activeShift.id,
                            shiftName: activeShift.name,
                          })
                        }
                      >
                        <Mic size={12} /> Áudio
                      </button>
                      <button
                        type="button"
                        className="mini-glass-tool-btn"
                        onClick={() => setChecklistPopupOpen(true)}
                        title="Checklist do turno"
                      >
                        <CheckSquare size={12} />
                        <span className="tabular-nums">{activeChecklist.length}</span>
                      </button>
                      <button
                        type="button"
                        className="mini-glass-tool-btn"
                        onClick={() => setTagsPopupOpen(true)}
                        title="Etiquetas (Tags)"
                      >
                        <Tag size={12} />
                        <span className="tabular-nums">{activeTagIds.length}</span>
                      </button>
                    </div>

                    {activeAudios.length > 0 && (
                      <div className="audio-inline-strip">
                        {activeAudios.map((aud, i) => (
                          <button
                            type="button"
                            key={aud.id}
                            className="audio-inline-chip"
                            onClick={() =>
                              setPlayerTarget({
                                shiftId: activeShift.id,
                                shiftName: activeShift.name,
                                initialIndex: i,
                              })
                            }
                          >
                            <Play size={10} fill="currentColor" /> {aud.label || `Áudio ${i + 1}`}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="compact-form-stack">
                      <label>
                        Nome do evento
                        <input
                          value={activeEntry?.title ?? ''}
                          onChange={(e) =>
                            patchEntry(activeShift.id, { title: e.target.value }, activeShift.start)
                          }
                          placeholder="Ex: Corrida, Futsal, Abertura..."
                        />
                      </label>

                      {/* Campo Localização (digitação livre multi-linha + botão Mapa com Pin Vermelho) */}
                      <label>
                        Localização (digite livremente ou marque o pin no mapa)
                        <div className="location-input-row">
                          <textarea
                            rows={2}
                            value={activeEntry?.locationText ?? ''}
                            onChange={(e) =>
                              patchEntry(
                                activeShift.id,
                                { locationText: e.target.value },
                                activeShift.start
                              )
                            }
                            placeholder="Rua, estádio, portão de acesso, quantas linhas quiser..."
                          />
                          <button
                            type="button"
                            className={`map-pin-trigger-btn ${activeEntry?.locationCoords ? 'has-pin' : ''}`}
                            onClick={() => setMapPopupOpen(true)}
                            title="Abrir mapa e colocar pin vermelho"
                          >
                            <MapPin size={16} />
                            <span>{activeEntry?.locationCoords ? 'Pin OK' : 'Mapa'}</span>
                          </button>
                        </div>
                      </label>

                      <label>
                        Notas rápidas
                        <textarea
                          value={activeEntry?.notes ?? ''}
                          onChange={(e) =>
                            patchEntry(activeShift.id, { notes: e.target.value }, activeShift.start)
                          }
                          placeholder="Observações importantes..."
                          rows={2}
                        />
                      </label>

                      <div className="form-grid compact-grid">
                        <label>
                          Valor ganho (R$)
                          <input
                            type="number"
                            min="0"
                            step="any"
                            className="tabular-nums"
                            value={activeEntry?.value || ''}
                            onChange={(e) =>
                              patchEntry(
                                activeShift.id,
                                { value: Number(e.target.value) },
                                activeShift.start
                              )
                            }
                            placeholder="R$ 0"
                          />
                        </label>
                        <label>
                          Custos (R$)
                          <input
                            type="number"
                            min="0"
                            step="any"
                            className="tabular-nums"
                            value={activeEntry?.cost || ''}
                            onChange={(e) =>
                              patchEntry(
                                activeShift.id,
                                { cost: Number(e.target.value) },
                                activeShift.start
                              )
                            }
                            placeholder="R$ 0"
                          />
                        </label>
                      </div>

                      <div className="pay-status-row">
                        <span>Pagamento</span>
                        <div className="pay-status-segment">
                          {(['paid', 'pending', 'deposit'] as PaymentStatus[]).map((st) => (
                            <button
                              type="button"
                              key={st}
                              className={`pay-seg-btn ${
                                (activeEntry?.paymentStatus ?? 'paid') === st
                                  ? `active status-${st}`
                                  : ''
                              }`}
                              onClick={() =>
                                patchEntry(activeShift.id, { paymentStatus: st }, activeShift.start)
                              }
                            >
                              {paymentStatusLabel(st)}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="form-grid compact-grid">
                        <label>
                          Horário do evento
                          <LiquidTimePicker
                            value={activeEntry?.eventTime ?? activeShift.start}
                            onChange={(t) =>
                              patchEntry(activeShift.id, { eventTime: t }, activeShift.start)
                            }
                            label="Horário do evento"
                          />
                        </label>
                        <label>
                          Despertar às
                          <LiquidTimePicker
                            value={activeEntry?.alarmTime ?? ''}
                            onChange={(t) =>
                              patchEntry(activeShift.id, { alarmTime: t }, activeShift.start)
                            }
                            disabled={!activeEntry?.alarm}
                            label="Horário do alarme"
                          />
                        </label>
                      </div>

                      <div className="alarm-control-line">
                        <div className="alarm-toggle-inline">
                          <span>Alarme a nível de sistema</span>
                          <button
                            type="button"
                            className={`toggle ${activeEntry?.alarm ? 'on' : ''}`}
                            onClick={() => {
                              const nextAlarm = !activeEntry?.alarm;
                              patchEntry(
                                activeShift.id,
                                {
                                  alarm: nextAlarm,
                                  alarmTime:
                                    activeEntry?.alarmTime ||
                                    activeEntry?.eventTime ||
                                    activeShift.start,
                                },
                                activeShift.start
                              );
                              if (nextAlarm) void checkAlarmPermissionsIfNeeded();
                            }}
                          >
                            <span />
                          </button>
                        </div>

                        {needsAlarmPermBanner && activeEntry?.alarm && (
                          <button
                            type="button"
                            className="alarm-perm-alert-btn"
                            onClick={onOpenAlarmPermissions}
                          >
                            <ShieldAlert size={14} />
                            <span>Ative a sobreposição no Android para o alarme tocar sobre outros apps</span>
                          </button>
                        )}

                        {activeEntry?.alarm && (
                          <div className="alarm-presets-row">
                            {ALARM_OFFSETS.map((off) => (
                              <button
                                type="button"
                                key={off.mins}
                                className="alarm-preset-chip"
                                onClick={() => {
                                  const base = activeEntry?.eventTime || activeShift.start;
                                  patchEntry(
                                    activeShift.id,
                                    { alarmTime: subtractMinutesFromTime(base, off.mins) },
                                    activeShift.start
                                  );
                                }}
                              >
                                {off.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="media-section">
                        <div className="media-row compact-media">
                          <label
                            className={`upload-button sm ${
                              activeImageKeys.length >= MAX_PHOTOS_PER_SHIFT ? 'disabled' : ''
                            }`}
                          >
                            <ImagePlus size={14} /> Fotos ({activeImageKeys.length}/
                            {MAX_PHOTOS_PER_SHIFT})
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              disabled={activeImageKeys.length >= MAX_PHOTOS_PER_SHIFT}
                              onChange={(e) => {
                                void addOriginalImages(
                                  activeShift.id,
                                  e.target.files,
                                  activeShift.start
                                );
                                e.target.value = '';
                              }}
                            />
                          </label>
                          <label
                            className={`upload-button sm ${
                              activeImageKeys.length >= MAX_PHOTOS_PER_SHIFT ? 'disabled' : ''
                            }`}
                          >
                            <Camera size={14} /> Câmera
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              disabled={activeImageKeys.length >= MAX_PHOTOS_PER_SHIFT}
                              onChange={(e) => {
                                void addOriginalImages(
                                  activeShift.id,
                                  e.target.files,
                                  activeShift.start
                                );
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {activeEntry && mode === 'edit' && (
                            <button
                              type="button"
                              className="danger-link"
                              onClick={() => clearShiftEntry(activeShift.id)}
                            >
                              <Trash2 size={14} /> Limpar
                            </button>
                          )}
                        </div>

                        {activeImageKeys.length > 0 && (
                          <div className="multi-thumb-strip" aria-label="Fotos anexadas neste turno">
                            <AnimatePresence initial={false}>
                              {activeImageKeys.map((k, idx) => {
                                const url = imageMap[k];
                                const isCover = idx === 0;
                                return (
                                  <motion.div
                                    layout
                                    key={k}
                                    initial={{ opacity: 0, scale: 0.8 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.55 }}
                                    transition={{ duration: 0.16 }}
                                    className={`thumb-item ${isCover ? 'is-cover' : ''}`}
                                  >
                                    <button
                                      type="button"
                                      className="image-thumb sm"
                                      onClick={() => openGalleryForShift(activeShift.id, idx)}
                                      aria-label={`Ver foto ${idx + 1}`}
                                    >
                                      {url ? (
                                        <img src={url} alt={`Foto ${idx + 1}`} />
                                      ) : (
                                        <ImagePlus size={14} />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      className={`thumb-cover-btn ${isCover ? 'active' : ''}`}
                                      onClick={(ev) => {
                                        ev.stopPropagation();
                                        setAsCoverImage(activeShift.id, k);
                                      }}
                                      title={isCover ? 'Foto principal de capa' : 'Definir como capa'}
                                      aria-label="Definir como foto de capa"
                                    >
                                      <Star size={9} fill={isCover ? 'currentColor' : 'none'} />
                                    </button>
                                    <button
                                      type="button"
                                      className="thumb-remove-btn"
                                      onClick={(ev) => {
                                        ev.stopPropagation();
                                        removeOneImage(activeShift.id, k);
                                      }}
                                      aria-label={`Excluir foto ${idx + 1}`}
                                    >
                                      <X size={10} strokeWidth={2.8} />
                                    </button>
                                  </motion.div>
                                );
                              })}
                            </AnimatePresence>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <footer className="modal-footer sticky-footer">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    if (mode === 'create-shift') cancelCreateShift();
                    else setMode('preview');
                  }}
                >
                  Cancelar
                </button>
                <button type="button" className="primary-button" onClick={handleSaveModal}>
                  <motion.span
                    key={savingMorph ? 'done' : 'save'}
                    initial={{ rotate: -90, scale: 0.6 }}
                    animate={{ rotate: 0, scale: 1 }}
                    transition={{ duration: 0.16 }}
                    style={{ display: 'inline-flex' }}
                  >
                    {savingMorph ? <Check size={16} /> : <Save size={15} />}
                  </motion.span>
                  {savingMorph ? 'Salvo!' : 'Salvar dia'}
                </button>
              </footer>
            </div>
          )}
        </motion.div>
      </motion.div>

      {/* Pop-up Mapa com Pin Vermelho */}
      <LocationMapModal
        open={mapPopupOpen}
        initialCoords={activeEntry?.locationCoords}
        initialText={activeEntry?.locationText}
        onClose={() => setMapPopupOpen(false)}
        onConfirm={(coords, suggested) => {
          if (!activeShift) return;
          const nextPatch: Partial<Entry> = { locationCoords: coords };
          if (suggested && !activeEntry?.locationText?.trim()) {
            nextPatch.locationText = suggested;
          }
          patchEntry(activeShift.id, nextPatch, activeShift.start);
        }}
      />

      {/* Pop-up Checklist */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {checklistPopupOpen && activeShift && (
              <motion.div
                className="popup-backdrop z-top"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setChecklistPopupOpen(false)}
              >
                <motion.div
                  className="glass-popup glass-panel"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.16 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="popup-header">
                    <div>
                      <span className="eyebrow">CHECKLIST · {activeShift.name}</span>
                      <h3>Itens do evento</h3>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setChecklistPopupOpen(false)}
                    >
                      <X size={19} />
                    </button>
                  </header>

                  <div className="checklist-add-row">
                    <input
                      value={newCheckText}
                      onChange={(e) => setNewCheckText(e.target.value)}
                      placeholder="Ex: Baterias, Cartão SD, Contrato..."
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') addChecklistItem();
                      }}
                    />
                    <button type="button" className="primary-button sm" onClick={addChecklistItem}>
                      <Plus size={15} />
                    </button>
                  </div>

                  <div className="checklist-items-list">
                    {activeChecklist.length > 0 ? (
                      activeChecklist.map((item) => (
                        <div key={item.id} className={`checklist-row ${item.done ? 'done' : ''}`}>
                          <button
                            type="button"
                            className={`chk-box ${item.done ? 'checked' : ''}`}
                            onClick={() => toggleChecklistItem(item.id)}
                          >
                            {item.done && (
                              <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
                                <path
                                  d="M3.2 8.4L6.5 11.7L13 4.8"
                                  stroke="currentColor"
                                  strokeWidth="2.4"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  className="svg-check-draw"
                                />
                              </svg>
                            )}
                          </button>
                          <span onClick={() => toggleChecklistItem(item.id)}>{item.text}</span>
                          <button
                            type="button"
                            className="icon-button sm"
                            onClick={() => removeChecklistItem(item.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))
                    ) : (
                      <div className="empty-chart">Nenhum item adicionado ao checklist ainda.</div>
                    )}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Pop-up Tags */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {tagsPopupOpen && activeShift && (
              <motion.div
                className="popup-backdrop z-top"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setTagsPopupOpen(false)}
              >
                <motion.div
                  className="glass-popup glass-panel"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.16 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="popup-header">
                    <div>
                      <span className="eyebrow">ETIQUETAS · {activeShift.name}</span>
                      <h3>Tags do evento</h3>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setTagsPopupOpen(false)}
                    >
                      <X size={19} />
                    </button>
                  </header>

                  <div className="tags-grid-pick">
                    {tags.map((t) => {
                      const active = activeTagIds.includes(t.id);
                      return (
                        <button
                          type="button"
                          key={t.id}
                          className={`tag-pick-chip ${active ? 'active' : ''}`}
                          style={{
                            borderColor: t.color,
                            background: active ? `${t.color}33` : 'transparent',
                          }}
                          onClick={() => toggleEntryTag(t.id)}
                        >
                          <i style={{ background: t.color }} />
                          <span>{t.name}</span>
                          {active && <Check size={12} />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="checklist-add-row" style={{ marginTop: 12 }}>
                    <input
                      type="color"
                      className="mini-color-dot-input"
                      value={newTagColor}
                      onChange={(e) => setNewTagColor(e.target.value)}
                    />
                    <input
                      value={newTagName}
                      onChange={(e) => setNewTagName(e.target.value)}
                      placeholder="Criar nova tag..."
                    />
                    <button
                      type="button"
                      className="primary-button sm"
                      onClick={() => {
                        if (!newTagName.trim()) return;
                        const created = onCreateTag(newTagName.trim(), newTagColor);
                        toggleEntryTag(created.id);
                        setNewTagName('');
                      }}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Pop-up Duplicar */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {dupTargetEntry && (
              <motion.div
                className="popup-backdrop z-top"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setDupTargetEntry(null)}
              >
                <motion.div
                  className="glass-popup glass-panel"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.16 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="popup-header">
                    <div>
                      <span className="eyebrow">CLONAR TURNO</span>
                      <h3>Duplicar para outra data</h3>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setDupTargetEntry(null)}
                    >
                      <X size={19} />
                    </button>
                  </header>
                  <label style={{ marginTop: 10 }}>
                    Escolha a data de destino
                    <input
                      type="date"
                      className="tabular-nums"
                      value={dupDate}
                      onChange={(e) => setDupDate(e.target.value)}
                    />
                  </label>
                  <footer className="modal-footer sticky-footer">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => setDupTargetEntry(null)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="primary-button"
                      disabled={!dupDate}
                      onClick={() => {
                        onDuplicateEntry(date, dupDate, dupTargetEntry);
                        setDupTargetEntry(null);
                      }}
                    >
                      <CopyPlus size={15} /> Duplicar
                    </button>
                  </footer>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Pop-up Recorrência */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {recurTargetEntry && (
              <motion.div
                className="popup-backdrop z-top"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setRecurTargetEntry(null)}
              >
                <motion.div
                  className="glass-popup glass-panel"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.16 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="popup-header">
                    <div>
                      <span className="eyebrow">EVENTO RECORRENTE</span>
                      <h3>Repetir automaticamente</h3>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setRecurTargetEntry(null)}
                    >
                      <X size={19} />
                    </button>
                  </header>
                  <div className="recur-freq-grid">
                    {(
                      [
                        ['daily', 'Diária'],
                        ['weekly', 'Semanal'],
                        ['biweekly', 'Quinzenal'],
                        ['monthly', 'Mensal'],
                      ] as [RecurrenceFrequency, string][]
                    ).map(([id, label]) => (
                      <button
                        type="button"
                        key={id}
                        className={`recur-btn ${recurFreq === id ? 'active' : ''}`}
                        onClick={() => setRecurFreq(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label style={{ marginTop: 10 }}>
                    Quantidade de repetições futuras (1 a 24)
                    <input
                      type="number"
                      min={1}
                      max={24}
                      className="tabular-nums"
                      value={recurCount}
                      onChange={(e) =>
                        setRecurCount(Math.min(24, Math.max(1, Number(e.target.value || 1))))
                      }
                    />
                  </label>
                  <footer className="modal-footer sticky-footer">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => setRecurTargetEntry(null)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => {
                        onCreateRecurrence(date, recurTargetEntry, recurFreq, recurCount);
                        setRecurTargetEntry(null);
                      }}
                    >
                      <Repeat size={15} /> Gerar {recurCount}x
                    </button>
                  </footer>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Pop-up Roda de Cores */}
      <AnimatePresence>
        {colorPopupOpen && newShiftDraft && (
          <motion.div
            className="popup-backdrop z-top"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setColorPopupOpen(false)}
          >
            <motion.div
              className="glass-popup color-popup glass-panel"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
            >
              <header className="popup-header">
                <div>
                  <span className="eyebrow">COR DO VIDRO</span>
                  <h3>Roda de cores completa</h3>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setColorPopupOpen(false)}
                >
                  <X size={18} />
                </button>
              </header>
              <div className="color-picker">
                <div className="color-wheel">
                  <input
                    type="color"
                    value={normalizeHex(newShiftDraft.color)}
                    onChange={(e) =>
                      setNewShiftDraft({ ...newShiftDraft, color: e.target.value })
                    }
                    aria-label="Escolher qualquer cor"
                  />
                  <span
                    className="color-wheel-center"
                    style={{ background: normalizeHex(newShiftDraft.color) }}
                  />
                </div>
                <div>
                  <strong className="tabular-nums">{normalizeHex(newShiftDraft.color)}</strong>
                  <input
                    className="hex-input tabular-nums"
                    value={newShiftDraft.color}
                    onChange={(e) =>
                      setNewShiftDraft({ ...newShiftDraft, color: e.target.value })
                    }
                    placeholder="#A9D9EE"
                  />
                </div>
              </div>
              <div className="color-options">
                {PALETTES.map((color) => (
                  <button
                    type="button"
                    key={color}
                    style={{ background: color }}
                    className={normalizeHex(newShiftDraft.color) === color ? 'chosen' : ''}
                    onClick={() => setNewShiftDraft({ ...newShiftDraft, color })}
                  >
                    {normalizeHex(newShiftDraft.color) === color && (
                      <Check size={14} color="#20252d" />
                    )}
                  </button>
                ))}
              </div>
              <div className="popup-footer-single" style={{ marginTop: 14 }}>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => setColorPopupOpen(false)}
                >
                  <Check size={15} /> Usar esta cor
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <Lightbox
        open={lightboxState.open}
        images={lightboxState.images}
        initialIndex={lightboxState.index}
        onClose={() => setLightboxState((s) => ({ ...s, open: false }))}
        onDownload={(idx) => void handleDownloadLightboxPhoto(idx)}
      />

      <AudioRecorderPopup
        open={Boolean(recorderTarget)}
        shiftName={recorderTarget?.shiftName ?? ''}
        currentCount={
          recorderTarget
            ? getEntryAudios(draft.find((e) => e.shiftId === recorderTarget.shiftId)).length
            : 0
        }
        onClose={() => setRecorderTarget(null)}
        onRecorded={(blob, dur, peaks) => {
          if (recorderTarget) {
            void handleSaveRecordedAudio(recorderTarget.shiftId, blob, dur, peaks);
          }
        }}
      />

      <AudioPlayerPopup
        open={Boolean(playerTarget)}
        shiftName={playerTarget?.shiftName ?? ''}
        audios={playerAudios}
        initialIndex={playerTarget?.initialIndex ?? 0}
        onClose={() => setPlayerTarget(null)}
        onDelete={(audioId) => {
          if (playerTarget) handleDeleteAudio(playerTarget.shiftId, audioId);
        }}
        onRename={(audioId, label) => {
          if (playerTarget) handleRenameAudio(playerTarget.shiftId, audioId, label);
        }}
        onRequestRecord={() => {
          if (playerTarget) {
            setRecorderTarget({
              shiftId: playerTarget.shiftId,
              shiftName: playerTarget.shiftName,
            });
          }
        }}
        onNotify={onNotify}
      />
    </>
  );
}
