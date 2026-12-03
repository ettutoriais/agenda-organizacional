import { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  BellRing,
  FolderOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  FileText,
  HardDrive,
  LogOut,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  APP_NAME,
  APP_VERSION,
  AccentPreset,
  AppPreferences,
  Entries,
  Entry,
  GridDensity,
  PT_MONTHS_SHORT,
  Shift,
  ThemeMode,
  formatBytesSmart,
  formatMoney,
  getEntryTags,
  shiftStyle,
  toLocalIso,
} from '../types';
import { StorageStats, getStorageStats } from '../storage';
import {
  AlarmPermissionsStatus,
  DeviceStorageInfo,
  getAlarmPermissionsStatus,
  getDeviceStorageInfo,
  isNativeAndroidApp,
  openBatterySettings,
  openExactAlarmSettings,
  openFullScreenIntentSettings,
  openOverlaySettings,
} from '../nativeAlarm';
import { useBackHandler } from '../backStack';
import { ShiftIcon } from './ShiftIcon';

/* ==================== 1. BUSCA GLOBAL INSTANTÂNEA ==================== */
export function GlobalSearchPopup({
  open,
  entries,
  shifts,
  prefs,
  theme,
  onClose,
  onSelectDate,
}: {
  open: boolean;
  entries: Entries;
  shifts: Shift[];
  prefs: AppPreferences;
  theme: ThemeMode;
  onClose: () => void;
  onSelectDate: (dateIso: string) => void;
}) {
  const [query, setQuery] = useState('');
  useBackHandler(open, onClose);

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: { date: string; entry: Entry; shift?: Shift }[] = [];
    Object.entries(entries)
      .sort(([a], [b]) => b.localeCompare(a))
      .forEach(([date, list]) => {
        list.forEach((entry) => {
          const shift = shifts.find((s) => s.id === entry.shiftId);
          const tagNames = getEntryTags(entry)
            .map((id) => prefs.tags.find((t) => t.id === id)?.name || '')
            .join(' ');
          const haystack = `${entry.title} ${entry.notes} ${entry.locationText ?? ''} ${shift?.name ?? ''} ${entry.value} ${tagNames} ${date}`.toLowerCase();
          if (!q || haystack.includes(q)) {
            out.push({ date, entry, shift });
          }
        });
      });
    return out.slice(0, 40);
  }, [query, entries, shifts, prefs.tags]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="popup-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
        >
          <motion.div
            className="glass-popup search-popup glass-panel"
            initial={{ opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="popup-header">
              <div>
                <span className="eyebrow">BUSCA GLOBAL</span>
                <h3>Encontrar eventos</h3>
              </div>
              <button type="button" className="icon-button" onClick={onClose}>
                <X size={19} />
              </button>
            </header>

            <div className="search-input-wrap">
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Nome, local, nota, tag, turno ou valor..."
                autoFocus
              />
            </div>

            <div className="search-results-list">
              {results.length > 0 ? (
                results.map(({ date, entry, shift }) => {
                  const [y, m, d] = date.split('-');
                  return (
                    <button
                      type="button"
                      key={`${date}-${entry.id}`}
                      className="volume-event-row"
                      style={shiftStyle(shift?.color ?? '#759F8C', theme)}
                      onClick={() => {
                        onClose();
                        onSelectDate(date);
                      }}
                    >
                      <span className="ver-date tabular-nums">
                        {d}/{m}/{y.slice(2)}
                      </span>
                      <div className="ver-info">
                        <strong>{entry.title || shift?.name || 'Evento'}</strong>
                        <small className="tabular-nums">
                          {shift?.name} · {entry.eventTime || shift?.start}
                          {entry.locationText ? ` · ${entry.locationText}` : ''}
                        </small>
                      </div>
                      <b className="ver-val tabular-nums">
                        {formatMoney(entry.value, prefs.privacyMode)}
                      </b>
                    </button>
                  );
                })
              ) : (
                <div className="empty-preview illustrated" style={{ marginTop: 8 }}>
                  <Search size={20} />
                  <strong>Nenhum resultado encontrado</strong>
                  <span>Tente buscar por outro termo ou valor.</span>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

/* ==================== 2. SELETOR RÁPIDO DE MÊS E ANO ==================== */
export function MonthYearPickerPopup({
  open,
  cursor,
  onClose,
  onPick,
}: {
  open: boolean;
  cursor: Date;
  onClose: () => void;
  onPick: (year: number, month: number) => void;
}) {
  const [year, setYear] = useState(cursor.getFullYear());
  useBackHandler(open, onClose);

  useEffect(() => {
    if (open) setYear(cursor.getFullYear());
  }, [open, cursor]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="popup-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="glass-popup month-picker-popup glass-panel"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="popup-header">
              <div>
                <span className="eyebrow">NAVEGAÇÃO RÁPIDA</span>
                <h3>Escolher Mês e Ano</h3>
              </div>
              <button type="button" className="icon-button" onClick={onClose}>
                <X size={19} />
              </button>
            </header>

            <div className="year-stepper-row tabular-nums">
              <button
                type="button"
                className="icon-button soft sm"
                onClick={() => setYear((y) => y - 1)}
              >
                <ChevronLeft size={18} />
              </button>
              <strong>{year}</strong>
              <button
                type="button"
                className="icon-button soft sm"
                onClick={() => setYear((y) => y + 1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>

            <div className="month-grid-12">
              {PT_MONTHS_SHORT.map((label, idx) => {
                const isCurrent = year === cursor.getFullYear() && idx === cursor.getMonth();
                return (
                  <button
                    type="button"
                    key={label}
                    className={`month-cell-btn ${isCurrent ? 'active' : ''}`}
                    onClick={() => {
                      onPick(year, idx);
                      onClose();
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

/* ==================== 3. RESUMO DA SEMANA (PRÓXIMOS 7 DIAS) ==================== */
export function WeeklySummaryPopup({
  open,
  entries,
  shifts,
  privacyMode,
  theme,
  onClose,
  onSelectDate,
}: {
  open: boolean;
  entries: Entries;
  shifts: Shift[];
  privacyMode: boolean;
  theme: ThemeMode;
  onClose: () => void;
  onSelectDate: (dateIso: string) => void;
}) {
  useBackHandler(open, onClose);

  const weekData = useMemo(() => {
    const start = new Date();
    const items: { date: string; dayLabel: string; entry: Entry; shift?: Shift }[] = [];
    let total = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const iso = toLocalIso(d);
      const dayLabel = new Intl.DateTimeFormat('pt-BR', {
        weekday: 'short',
        day: '2-digit',
        month: '2-digit',
      }).format(d);
      (entries[iso] ?? []).forEach((entry) => {
        total += Number(entry.value || 0);
        items.push({
          date: iso,
          dayLabel,
          entry,
          shift: shifts.find((s) => s.id === entry.shiftId),
        });
      });
    }
    return { items, total };
  }, [entries, shifts, open]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="popup-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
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
                <span className="eyebrow">PRÓXIMOS 7 DIAS</span>
                <h3>Resumo da Semana</h3>
              </div>
              <button type="button" className="icon-button" onClick={onClose}>
                <X size={19} />
              </button>
            </header>

            <div className="day-total" style={{ margin: '10px 0 8px' }}>
              <span>Previsto na semana ({weekData.items.length} eventos)</span>
              <strong className="tabular-nums">{formatMoney(weekData.total, privacyMode)}</strong>
            </div>

            <div className="search-results-list">
              {weekData.items.length > 0 ? (
                weekData.items.map(({ date, dayLabel, entry, shift }) => (
                  <button
                    type="button"
                    key={`${date}-${entry.id}`}
                    className="volume-event-row"
                    style={shiftStyle(shift?.color ?? '#759F8C', theme)}
                    onClick={() => {
                      onClose();
                      onSelectDate(date);
                    }}
                  >
                    <span className="ver-date tabular-nums">{dayLabel}</span>
                    <div className="ver-info">
                      <strong className="inline-flex items-center gap-1">
                        <ShiftIcon icon={shift?.icon} size={11} /> {entry.title || shift?.name}
                      </strong>
                      <small className="tabular-nums">
                        {shift?.name} · {entry.eventTime || shift?.start}
                      </small>
                    </div>
                    <b className="ver-val tabular-nums">
                      {formatMoney(entry.value, privacyMode)}
                    </b>
                  </button>
                ))
              ) : (
                <div className="empty-preview illustrated">
                  <CalendarDays size={20} />
                  <strong>Semana tranquila</strong>
                  <span>Nenhum compromisso nos próximos 7 dias.</span>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

/* ==================== 4. BLOCO DE NOTAS DO MÊS ==================== */
export function MonthNotesPopup({
  open,
  monthPrefix,
  monthTitle,
  value,
  onSave,
  onClose,
}: {
  open: boolean;
  monthPrefix: string;
  monthTitle: string;
  value: string;
  onSave: (monthPrefix: string, text: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(value);
  useBackHandler(open, onClose);

  useEffect(() => {
    if (open) setText(value);
  }, [open, value]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="popup-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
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
                <span className="eyebrow">ANOTAÇÕES GERAIS</span>
                <h3>Bloco de Notas · {monthTitle}</h3>
              </div>
              <button type="button" className="icon-button" onClick={onClose}>
                <X size={19} />
              </button>
            </header>
            <textarea
              className="month-notes-area"
              rows={7}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Escreva metas do mês, pendências gerais ou lembretes avulsos..."
            />
            <footer className="modal-footer sticky-footer">
              <button type="button" className="secondary-button" onClick={onClose}>
                Cancelar
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  onSave(monthPrefix, text);
                  onClose();
                }}
              >
                <FileText size={15} /> Salvar notas
              </button>
            </footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

/* ==================== 5. POP-UP DEDICADO: PERMISSÕES DO ALARME A NÍVEL DE SISTEMA ==================== */
export function AlarmPermissionsPopup({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<AlarmPermissionsStatus>({
    canDrawOverlays: true,
    canScheduleExactAlarms: true,
    canUseFullScreenIntent: true,
    ignoringBatteryOptimizations: true,
  });

  useBackHandler(open, onClose);

  async function refresh() {
    setStatus(await getAlarmPermissionsStatus());
  }

  useEffect(() => {
    if (!open) return;
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [open]);

  if (typeof document === 'undefined') return null;

  const items = [
    {
      ok: status.canDrawOverlays,
      title: 'Exibir sobre outros apps',
      desc: 'Permite abrir o despertador em cima de qualquer aplicativo aberto.',
      action: () => void openOverlaySettings(),
    },
    {
      ok: status.canScheduleExactAlarms,
      title: 'Alarmes e lembretes exatos',
      desc: 'Garante disparo no segundo exato configurado.',
      action: () => void openExactAlarmSettings(),
    },
    {
      ok: status.canUseFullScreenIntent,
      title: 'Despertar na tela bloqueada',
      desc: 'Acende a tela bloqueada e sobrepõe o bloqueio.',
      action: () => void openFullScreenIntentSettings(),
    },
    {
      ok: status.ignoringBatteryOptimizations,
      title: 'Sem restrição de bateria',
      desc: 'Impede o Android de suspender o alarme em segundo plano.',
      action: () => void openBatterySettings(),
    },
  ];

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="popup-backdrop z-top"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="glass-popup glass-panel"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.17 }}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="popup-header">
              <div>
                <span className="eyebrow">DESPERTADOR A NÍVEL DE SISTEMA</span>
                <h3>Permissões do Android</h3>
              </div>
              <button type="button" className="icon-button" onClick={onClose}>
                <X size={19} />
              </button>
            </header>

            <p className="popup-subtitle">
              Para o alarme tocar automaticamente e sobrepor outros aplicativos e a tela bloqueada,
              ative as chaves abaixo no seu aparelho:
            </p>

            <div className="alarm-perm-list">
              {items.map((it) => (
                <div key={it.title} className="alarm-perm-row">
                  <div className="alarm-perm-copy">
                    <strong className="inline-flex items-center gap-1">
                      {it.ok ? (
                        <ShieldCheck size={14} color="#22C55E" />
                      ) : (
                        <BellRing size={14} color="#F59E0B" />
                      )}{' '}
                      {it.title}
                    </strong>
                    <small>{it.desc}</small>
                  </div>
                  {it.ok ? (
                    <span className="perm-ok-pill">Ativo</span>
                  ) : (
                    <button type="button" className="primary-button sm" onClick={it.action}>
                      Ativar
                    </button>
                  )}
                </div>
              ))}
            </div>

            <footer className="modal-footer sticky-footer">
              <button type="button" className="secondary-button" onClick={() => void refresh()}>
                Atualizar status
              </button>
              <button type="button" className="primary-button" onClick={onClose}>
                Concluir
              </button>
            </footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

/* ==================== 6. POP-UP DEDICADO: BACKUP EM NUVEM (GOOGLE DRIVE) + BACKUP LOCAL ==================== */
export type CloudActionState = 'idle' | 'signing-in' | 'uploading' | 'restoring' | 'local-export';

export type BackupResultInfo = {
  success: boolean;
  title: string;
  fileName?: string;
  locationLabel?: string;
  sizeBytes?: number;
  summaryText?: string;
  errorDetail?: string;
};

export function CloudBackupPopup({
  open,
  prefs,
  action,
  onGoogleSignIn,
  onCancelSignIn,
  onGoogleSignOut,
  onBackupNowCloud,
  onRestoreLatestCloud,
  onToggleAutoBackup,
  onExportFullLocal,
  onExportLightLocal,
  onImportLocal,
  onClose,
}: {
  open: boolean;
  prefs: AppPreferences;
  action: CloudActionState;
  onGoogleSignIn: () => Promise<void>;
  onCancelSignIn: () => void;
  onGoogleSignOut: () => void;
  onBackupNowCloud: () => Promise<void>;
  onRestoreLatestCloud: () => Promise<void>;
  onToggleAutoBackup: (enabled: boolean) => void;
  onExportFullLocal: () => Promise<void>;
  onExportLightLocal: () => Promise<void>;
  onImportLocal: (event: ChangeEvent<HTMLInputElement>) => void;
  onClose: () => void;
}) {
  useBackHandler(open, onClose);

  if (typeof document === 'undefined') return null;

  const isConnected = Boolean(prefs.googleAccountEmail);
  const isBusy = action !== 'idle';

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="popup-backdrop z-top"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="glass-popup backup-hub-popup glass-panel"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="popup-header">
              <div>
                <span className="eyebrow">BACKUP & NUVEM · GOOGLE DRIVE</span>
                <h3>Salvar e Restaurar Dados</h3>
              </div>
              <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar">
                <X size={19} />
              </button>
            </header>

            <div className="backup-popup-stack">
              {/* Bloco Google Drive */}
              <div className="settings-section">
                <div className="cloud-account-row">
                  <div className="cloud-icon-orb">
                    <Cloud size={18} />
                  </div>
                  <div className="cloud-account-copy">
                    <strong>{isConnected ? prefs.googleAccountEmail : 'Google Drive desconectado'}</strong>
                    <small>
                      {action === 'signing-in'
                        ? 'Aguardando confirmação no navegador Google...'
                        : prefs.lastCloudBackupName
                        ? `Último: ${prefs.lastCloudBackupName}`
                        : 'Eventos, fotos, áudios, notas e financeiro salvos na sua conta Google.'}
                    </small>
                  </div>
                  {action === 'signing-in' ? (
                    <button
                      type="button"
                      className="danger-glass-btn sm cloud-auth-btn"
                      onClick={onCancelSignIn}
                    >
                      Cancelar
                    </button>
                  ) : isConnected ? (
                    <button
                      type="button"
                      className="icon-button sm cloud-auth-btn"
                      disabled={isBusy}
                      onClick={onGoogleSignOut}
                      title="Desconectar conta Google"
                    >
                      <LogOut size={15} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="primary-button sm cloud-auth-btn"
                      disabled={isBusy}
                      onClick={() => void onGoogleSignIn()}
                    >
                      Entrar
                    </button>
                  )}
                </div>

                <div className="settings-toggle-row backup-toggle-row">
                  <div className="settings-toggle-copy">
                    <strong>Backup automático às 02:00</strong>
                    <small>Salva toda madrugada em sequência (00001, 00002...)</small>
                  </div>
                  <button
                    type="button"
                    className={`toggle ${prefs.autoCloudBackup ? 'on' : ''}`}
                    onClick={() => onToggleAutoBackup(!prefs.autoCloudBackup)}
                  >
                    <span />
                  </button>
                </div>

                <div className="backup-btn-grid">
                  <button
                    type="button"
                    className="primary-button sm"
                    disabled={isBusy}
                    onClick={() => void onBackupNowCloud()}
                  >
                    <CloudUpload size={14} />{' '}
                    {action === 'uploading' ? 'Enviando...' : 'Backup Agora'}
                  </button>
                  <button
                    type="button"
                    className="secondary-button sm"
                    disabled={isBusy}
                    onClick={() => void onRestoreLatestCloud()}
                  >
                    <CloudDownload size={14} />{' '}
                    {action === 'restoring' ? 'Restaurando...' : 'Restaurar Último'}
                  </button>
                </div>
              </div>

              {/* Bloco Backup Local */}
              <div className="settings-section">
                <span className="eyebrow">BACKUP LOCAL · DOWNLOADS / SMART AGENDA</span>
                <p className="popup-subtitle backup-local-desc">
                  Grava o arquivo numerado direto em <b>Downloads / Smart Agenda</b> na memória interna do celular.
                </p>
                <div className="backup-btn-grid">
                  <button
                    type="button"
                    className="primary-button sm"
                    disabled={isBusy}
                    onClick={() => void onExportFullLocal()}
                  >
                    <Database size={14} />{' '}
                    {action === 'local-export' ? 'Salvando...' : 'Completo (+Mídias)'}
                  </button>
                  <button
                    type="button"
                    className="secondary-button sm"
                    disabled={isBusy}
                    onClick={() => void onExportLightLocal()}
                  >
                    <Download size={14} /> JSON Leve
                  </button>
                </div>
                <label className={`secondary-button sm backup-restore-local-btn ${isBusy ? 'disabled' : ''}`}>
                  <Upload size={14} /> Restaurar Backup Local
                  <input
                    type="file"
                    accept=".json,application/json,text/plain,*/*"
                    disabled={isBusy}
                    onChange={onImportLocal}
                  />
                </label>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

/* ==================== 6B. POP-UP DE CONFIRMAÇÃO REAL DE BACKUP (LOCAL E GOOGLE DRIVE) ==================== */
export function BackupResultPopup({
  info,
  onClose,
}: {
  info: BackupResultInfo | null;
  onClose: () => void;
}) {
  useBackHandler(Boolean(info), onClose);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {info && (
        <motion.div
          className="popup-backdrop z-top-max"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
        >
          <motion.div
            className="glass-popup backup-result-popup glass-panel"
            initial={{ opacity: 0, scale: 0.92, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8 }}
            transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="backup-result-hero">
              <div className={`backup-result-icon ${info.success ? 'ok' : 'fail'}`}>
                {info.success ? <Check size={26} strokeWidth={2.6} /> : <AlertCircle size={26} />}
              </div>
              <h3>{info.title}</h3>
              {info.summaryText && <p className="backup-result-summary">{info.summaryText}</p>}
            </div>

            {info.success ? (
              <div className="backup-result-details">
                {info.locationLabel && (
                  <div className="backup-detail-row">
                    <span className="bdr-label">
                      <FolderOpen size={12} /> Onde foi salvo
                    </span>
                    <strong>{info.locationLabel}</strong>
                  </div>
                )}
                {info.fileName && (
                  <div className="backup-detail-row">
                    <span className="bdr-label">Arquivo</span>
                    <strong className="bdr-filename">{info.fileName}</strong>
                  </div>
                )}
                {typeof info.sizeBytes === 'number' && info.sizeBytes > 0 && (
                  <div className="backup-detail-row">
                    <span className="bdr-label">Tamanho</span>
                    <strong className="tabular-nums">{formatBytesSmart(info.sizeBytes)}</strong>
                  </div>
                )}
              </div>
            ) : (
              <div className="backup-result-error-box">
                <strong>O arquivo NÃO foi salvo.</strong>
                <p>{info.errorDetail || 'Verifique a conexão ou permissões do aparelho e tente novamente.'}</p>
              </div>
            )}

            <div className="popup-footer-single" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="primary-button"
                style={{ width: '100%' }}
                onClick={onClose}
              >
                OK, entendido
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

/* ==================== 7. CONFIGURAÇÕES, 8 CORES + APLICAR + ARMAZENAMENTO EM GB ==================== */
const ACCENT_OPTIONS: { id: AccentPreset; label: string; color: string }[] = [
  { id: 'moss', label: 'Musgo', color: '#4A5D23' },
  { id: 'graphite', label: 'Grafite', color: '#475569' },
  { id: 'sapphire', label: 'Safira', color: '#2563EB' },
  { id: 'ruby', label: 'Rubi', color: '#DC2626' },
  { id: 'gold', label: 'Ouro', color: '#CA8A04' },
  { id: 'amethyst', label: 'Ametista', color: '#7C3AED' },
  { id: 'turquoise', label: 'Turquesa', color: '#0891B2' },
  { id: 'rose', label: 'Rosé', color: '#DB2777' },
];

const GB_PRESETS = [1, 2, 5, 10, 20];

export function AppSettingsPopup({
  open,
  prefs,
  onUpdatePrefs,
  onOpenCloudBackup,
  onOpenAlarmPermissions,
  onCleanOldMedia,
  onNotify,
  onClose,
}: {
  open: boolean;
  prefs: AppPreferences;
  onUpdatePrefs: (patch: Partial<AppPreferences>) => void;
  onOpenCloudBackup: () => void;
  onOpenAlarmPermissions: () => void;
  onCleanOldMedia: () => Promise<void>;
  onNotify: (msg: string) => void;
  onClose: () => void;
}) {
  const [stats, setStats] = useState<StorageStats>({ imageCount: 0, audioCount: 0, totalBytes: 0 });
  const [deviceStorage, setDeviceStorage] = useState<DeviceStorageInfo>({
    availableBytes: 32 * 1024 * 1024 * 1024,
    totalBytes: 64 * 1024 * 1024 * 1024,
  });
  const [pendingAccent, setPendingAccent] = useState<AccentPreset>(prefs.accent);
  const [storagePopupOpen, setStoragePopupOpen] = useState(false);
  const [limitGbDraft, setLimitGbDraft] = useState<number>(prefs.storageLimitGb);
  const [busy, setBusy] = useState(false);

  useBackHandler(storagePopupOpen, () => setStoragePopupOpen(false));
  useBackHandler(open && !storagePopupOpen, onClose);

  useEffect(() => {
    if (open) {
      setPendingAccent(prefs.accent);
      setLimitGbDraft(prefs.storageLimitGb);
      void getStorageStats().then(setStats);
      void getDeviceStorageInfo().then(setDeviceStorage);
    }
  }, [open, prefs.accent, prefs.storageLimitGb]);

  const limitBytes = Math.max(0.5, prefs.storageLimitGb) * 1024 * 1024 * 1024;
  const barPct = Math.min(100, Math.round((stats.totalBytes / limitBytes) * 100));
  const freeGbReal = Math.max(1, Math.floor((deviceStorage.availableBytes / (1024 * 1024 * 1024)) * 10) / 10);
  const maxSelectableGb = Math.max(1, Math.min(128, Math.floor(freeGbReal)));
  const selectedPreviewColor =
    ACCENT_OPTIONS.find((a) => a.id === pendingAccent)?.color ?? '#4A5D23';

  if (typeof document === 'undefined') return null;

  return (
    <>
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              className="popup-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
            >
              <motion.div
                className="glass-popup settings-hub-popup glass-panel"
                initial={{ opacity: 0, scale: 0.94, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 8 }}
                transition={{ duration: 0.17 }}
                onClick={(e) => e.stopPropagation()}
              >
                <header className="popup-header">
                  <div>
                    <span className="eyebrow">CONFIGURAÇÕES · v{APP_VERSION}</span>
                    <h3>Aparência & Armazenamento</h3>
                  </div>
                  <button type="button" className="icon-button" onClick={onClose}>
                    <X size={19} />
                  </button>
                </header>

                <div className="popup-body-fit settings-hub-body">
                  {/* 8 Cores de Destaque + Botão explícito APLICAR */}
                  <div className="settings-section">
                    <div className="accent-header-row">
                      <span className="eyebrow">CORES DE DESTAQUE</span>
                      <button
                        type="button"
                        className="apply-accent-btn"
                        disabled={pendingAccent === prefs.accent}
                        style={{ background: selectedPreviewColor }}
                        onClick={() => {
                          onUpdatePrefs({ accent: pendingAccent });
                          onNotify('Cor de destaque aplicada');
                        }}
                      >
                        <Check size={12} /> Aplicar
                      </button>
                    </div>
                    <div className="accent-presets-row">
                      {ACCENT_OPTIONS.map((opt) => (
                        <button
                          type="button"
                          key={opt.id}
                          className={`accent-pill-btn ${pendingAccent === opt.id ? 'active' : ''}`}
                          onClick={() => setPendingAccent(opt.id)}
                        >
                          <i style={{ background: opt.color }} />
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Modo Sol Forte + Densidade */}
                  <div className="settings-section">
                    <div className="settings-toggle-row">
                      <div>
                        <strong className="inline-flex items-center gap-1">
                          <Sun size={13} /> Modo Sol Forte (Alto Contraste)
                        </strong>
                        <small>Reforça bordas e leitura ao ar livre</small>
                      </div>
                      <button
                        type="button"
                        className={`toggle ${prefs.outdoorMode ? 'on' : ''}`}
                        onClick={() => onUpdatePrefs({ outdoorMode: !prefs.outdoorMode })}
                      >
                        <span />
                      </button>
                    </div>

                    <div className="settings-toggle-row" style={{ marginTop: 8 }}>
                      <div>
                        <strong>Densidade da grade</strong>
                        <small>Ajusta tamanho do texto nos dias</small>
                      </div>
                      <div className="pay-status-segment">
                        {(['compact', 'comfortable'] as GridDensity[]).map((d) => (
                          <button
                            type="button"
                            key={d}
                            className={`pay-seg-btn ${prefs.density === d ? 'active status-paid' : ''}`}
                            onClick={() => onUpdatePrefs({ density: d })}
                          >
                            {d === 'compact' ? 'Compacta' : 'Confort.'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Armazenamento Local CLICÁVEL para definir limite em GB */}
                  <div className="settings-section storage-card-box">
                    <button
                      type="button"
                      className="storage-clickable-head"
                      onClick={() => {
                        setLimitGbDraft(prefs.storageLimitGb);
                        setStoragePopupOpen(true);
                      }}
                    >
                      <div className="storage-top-row" style={{ width: '100%' }}>
                        <span className="inline-flex items-center gap-1">
                          <HardDrive size={13} /> <strong>Armazenamento local</strong>
                        </span>
                        <span className="storage-limit-pill tabular-nums">
                          {formatBytesSmart(stats.totalBytes)} / {prefs.storageLimitGb} GB ✎
                        </span>
                      </div>
                      <div className="gp-track" style={{ margin: '6px 0', width: '100%' }}>
                        <div
                          className="gp-fill"
                          style={{ width: `${Math.max(3, barPct)}%`, background: 'var(--moss-soft)' }}
                        />
                      </div>
                      <div className="storage-meta-row tabular-nums" style={{ width: '100%' }}>
                        <span>
                          {stats.imageCount} fotos · {stats.audioCount} áudios · Livre no celular: {freeGbReal} GB
                        </span>
                        <ChevronRight size={14} />
                      </div>
                    </button>

                    <button
                      type="button"
                      className="danger-glass-btn sm"
                      style={{ width: '100%', marginTop: 8 }}
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        await onCleanOldMedia();
                        setStats(await getStorageStats());
                        setBusy(false);
                      }}
                    >
                      <Trash2 size={13} /> Limpar mídias de meses antigos (mantém financeiro)
                    </button>
                  </div>

                  {/* Atalhos rápidos para Backup & Nuvem e Permissões do Despertador */}
                  <div className="settings-section">
                    <div className="backup-btn-grid">
                      <button
                        type="button"
                        className="primary-button sm"
                        onClick={() => {
                          onClose();
                          onOpenCloudBackup();
                        }}
                      >
                        <Cloud size={14} /> Backup & Nuvem
                      </button>
                      <button
                        type="button"
                        className="secondary-button sm"
                        onClick={() => {
                          onClose();
                          onOpenAlarmPermissions();
                        }}
                      >
                        <BellRing size={14} /> Alarme ({isNativeAndroidApp() ? 'Sistema' : 'Web'})
                      </button>
                    </div>
                  </div>

                  <div className="about-footer-line">
                    <Sparkles size={12} /> {APP_NAME} v{APP_VERSION} · by: ET Tutoriais
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Pop-up Liquid Glass dedicado: Definir Quantidade de GB para Armazenamento Local */}
      {createPortal(
        <AnimatePresence>
          {storagePopupOpen && (
            <motion.div
              className="popup-backdrop z-top-max"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setStoragePopupOpen(false)}
            >
              <motion.div
                className="glass-popup storage-quota-popup glass-panel"
                initial={{ opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 8 }}
                transition={{ duration: 0.17 }}
                onClick={(e) => e.stopPropagation()}
              >
                <header className="popup-header">
                  <div>
                    <span className="eyebrow">COTA DE ARMAZENAMENTO INTERNO</span>
                    <h3>Dedicar espaço em GB</h3>
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setStoragePopupOpen(false)}
                  >
                    <X size={19} />
                  </button>
                </header>

                <div className="quota-display-stage tabular-nums">
                  <strong>{limitGbDraft} GB</strong>
                  <span>
                    Disponível no celular: {freeGbReal} GB · Em uso agora: {formatBytesSmart(stats.totalBytes)}
                  </span>
                </div>

                <input
                  type="range"
                  className="liquid-range-slider"
                  min={1}
                  max={maxSelectableGb}
                  step={1}
                  value={Math.min(limitGbDraft, maxSelectableGb)}
                  onChange={(e) => setLimitGbDraft(Number(e.target.value))}
                />

                <div className="gb-presets-row tabular-nums">
                  {GB_PRESETS.filter((g) => g <= maxSelectableGb).map((g) => (
                    <button
                      type="button"
                      key={g}
                      className={`gb-preset-chip ${limitGbDraft === g ? 'active' : ''}`}
                      onClick={() => setLimitGbDraft(g)}
                    >
                      {g} GB
                    </button>
                  ))}
                </div>

                <label style={{ marginTop: 10 }}>
                  Ou digite a quantidade exata em GB (1 até {maxSelectableGb} GB)
                  <input
                    type="number"
                    min={1}
                    max={maxSelectableGb}
                    step={1}
                    className="tabular-nums"
                    value={limitGbDraft}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(maxSelectableGb, Number(e.target.value || 1)));
                      setLimitGbDraft(val);
                    }}
                  />
                </label>

                <footer className="modal-footer sticky-footer">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setStoragePopupOpen(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => {
                      onUpdatePrefs({ storageLimitGb: limitGbDraft });
                      setStoragePopupOpen(false);
                      onNotify(`Limite definido para ${limitGbDraft} GB`);
                    }}
                  >
                    <Check size={15} /> Aplicar {limitGbDraft} GB
                  </button>
                </footer>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
