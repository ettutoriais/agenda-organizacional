import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  CalendarDays,
  Check,
  Clock,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  MapPin,
  Share2,
  X,
} from 'lucide-react';
import {
  APP_NAME,
  Entry,
  Shift,
  ThemeMode,
  buildGoogleMapsUrl,
  getEntryChecklist,
  getEntryImageKeys,
  isAlarmFuture,
  paymentStatusLabel,
  shiftStyle,
} from '../types';
import { loadImageBlob, loadImageUrl, revokeIfBlobUrl } from '../storage';
import { downloadMediaToDevice } from '../nativeAlarm';
import { useBackHandler } from '../backStack';
import { Lightbox } from './Lightbox';
import { ShiftIcon } from './ShiftIcon';

export type UpcomingEventData = {
  date: string;
  entry: Entry;
  shift: Shift;
  eventDate: Date;
  coverKey?: string;
};

type UpcomingPreviewModalProps = {
  event: UpcomingEventData | null;
  theme: ThemeMode;
  onClose: () => void;
  onNotify?: (msg: string) => void;
};

function formatCountdownFull(targetMs: number, nowMs: number): string {
  const totalSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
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

export function UpcomingPreviewModal({ event, theme, onClose, onNotify }: UpcomingPreviewModalProps) {
  const [imageKeys, setImageKeys] = useState<string[]>([]);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const urlsRef = useRef<string[]>([]);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useBackHandler(Boolean(event) && !lightboxOpen, onClose);

  useEffect(() => {
    if (!event) return;
    setNotesExpanded(false);
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [event]);

  useEffect(() => {
    let active = true;
    if (!event) {
      urlsRef.current.forEach((u) => revokeIfBlobUrl(u));
      urlsRef.current = [];
      setImageKeys([]);
      setImageUrls([]);
      return;
    }

    const keys = getEntryImageKeys(event.entry);
    setImageKeys(keys);
    if (keys.length === 0) {
      urlsRef.current.forEach((u) => revokeIfBlobUrl(u));
      urlsRef.current = [];
      setImageUrls([]);
      return;
    }

    void Promise.all(keys.map((k) => loadImageUrl(k))).then((loaded) => {
      const valid = loaded.filter((u): u is string => Boolean(u));
      if (!active) {
        valid.forEach((u) => revokeIfBlobUrl(u));
        return;
      }
      urlsRef.current.forEach((u) => revokeIfBlobUrl(u));
      urlsRef.current = valid;
      setImageUrls(valid);
    });

    return () => {
      active = false;
      urlsRef.current.forEach((u) => revokeIfBlobUrl(u));
      urlsRef.current = [];
    };
  }, [event?.date, event?.entry.id]);

  if (typeof document === 'undefined') return null;

  const dateLabel = event
    ? new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date(`${event.date}T12:00:00`))
    : '';

  const coverUrl = imageUrls[0];
  const checklist = event ? getEntryChecklist(event.entry) : [];
  const doneCount = checklist.filter((c) => c.done).length;
  const alarmTimeStr = event ? event.entry.alarmTime || event.entry.eventTime || event.shift.start : '';
  const alarmArmedFuture = event ? event.entry.alarm && isAlarmFuture(event.date, alarmTimeStr) : false;
  const hasLocation = Boolean(event?.entry.locationText?.trim() || event?.entry.locationCoords);

  async function handleDownloadLightboxPhoto(idx: number) {
    const key = imageKeys[idx];
    if (!key) return;
    const blob = await loadImageBlob(key);
    if (!blob) {
      onNotify?.('Erro ao baixar imagem');
      return;
    }
    const base = `SmartAgenda_${event?.entry.title || 'Foto'}_${idx + 1}`;
    const res = await downloadMediaToDevice(blob, base, 'image');
    if (res.saved) onNotify?.(`Foto salva: ${res.fileName}`);
  }

  async function shareSummary() {
    if (!event) return;
    const lines = [
      `📅 *${event.entry.title || event.shift.name}*`,
      `🗓️ ${dateLabel} · ${event.shift.name} às ${event.entry.eventTime || event.shift.start}`,
      event.entry.locationText?.trim() ? `📍 Local: ${event.entry.locationText.trim()}` : '',
      event.entry.locationCoords
        ? `🗺️ Mapa: ${buildGoogleMapsUrl(event.entry.locationCoords, event.entry.locationText)}`
        : '',
      event.entry.alarm ? `⏰ Alarme: ${alarmTimeStr}` : '',
      event.entry.notes.trim() ? `📝 Notas: ${event.entry.notes.trim()}` : '',
      `— ${APP_NAME} (ET Tutoriais)`,
    ].filter(Boolean);
    const text = lines.join('\n');
    try {
      if (navigator.share) {
        await navigator.share({ title: event.entry.title || event.shift.name, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        onNotify?.('Resumo copiado para compartilhar');
      }
    } catch {
      // cancelado pelo usuário
    }
  }

  return (
    <>
      {createPortal(
        <AnimatePresence>
          {event && (
            <motion.div
              className="popup-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={onClose}
            >
              <motion.div
                className="glass-popup upcoming-preview-popup glass-panel"
                initial={{ opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
              >
                <header className="popup-header">
                  <div>
                    <span className="eyebrow">PRÉVIA · PRÓXIMO EVENTO</span>
                    <span className="upcoming-date-sub">{dateLabel}</span>
                  </div>
                  <div className="popup-header-actions">
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => void shareSummary()}
                      aria-label="Compartilhar resumo"
                      title="Compartilhar resumo"
                    >
                      <Share2 size={17} />
                    </button>
                    <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar">
                      <X size={19} />
                    </button>
                  </div>
                </header>

                <div className="popup-body-fit">
                  <div className="upcoming-cover-stage">
                    {coverUrl ? (
                      <button
                        type="button"
                        className="upcoming-cover-btn"
                        onClick={() => setLightboxOpen(true)}
                        aria-label="Ampliar imagem da capa"
                      >
                        <img src={coverUrl} alt="Capa do próximo evento" className="upcoming-cover-img" />
                        {imageUrls.length > 1 && (
                          <span className="upcoming-photo-count tabular-nums">
                            1/{imageUrls.length} fotos
                          </span>
                        )}
                      </button>
                    ) : (
                      <div className="upcoming-cover-empty" style={shiftStyle(event.shift.color, theme)}>
                        <ImageIcon size={24} />
                        <span>Sem imagem de capa anexada</span>
                      </div>
                    )}
                  </div>

                  <div className="upcoming-info-card" style={shiftStyle(event.shift.color, theme)}>
                    <div className="upcoming-info-top">
                      <span className="upcoming-shift-badge">
                        <ShiftIcon icon={event.shift.icon} size={12} />
                        {event.shift.name}
                      </span>
                      <span className="live-countdown tabular-nums">
                        <Clock size={11} /> Em {formatCountdownFull(event.eventDate.getTime(), nowMs)}
                      </span>
                    </div>

                    <div className="upcoming-title-status-row">
                      <h3 className="upcoming-event-title">
                        {event.entry.title || event.shift.name}
                      </h3>
                      <span className={`pay-badge status-${event.entry.paymentStatus ?? 'paid'}`}>
                        {paymentStatusLabel(event.entry.paymentStatus)}
                      </span>
                    </div>

                    <div className="upcoming-meta-grid tabular-nums">
                      <div className="upcoming-meta-pill">
                        <CalendarDays size={13} />
                        <span>
                          Horário: <strong>{event.entry.eventTime || event.shift.start}</strong>
                        </span>
                      </div>
                      <div className="upcoming-meta-pill">
                        <Bell
                          size={13}
                          className={alarmArmedFuture ? 'alarm-pulse-icon' : 'alarm-dim-icon'}
                        />
                        <span>
                          Alarme: <strong>{event.entry.alarm ? alarmTimeStr : 'Desativado'}</strong>
                        </span>
                      </div>
                    </div>

                    {/* Localização com descrição multi-linha + abrir pin vermelho no Google Maps */}
                    {hasLocation && (
                      <div className="upcoming-location-box">
                        <div className="upcoming-loc-top">
                          <span className="upcoming-notes-label">
                            <MapPin size={12} color="#EA4335" /> Localização
                          </span>
                          <a
                            href={buildGoogleMapsUrl(event.entry.locationCoords, event.entry.locationText)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="maps-launch-pill"
                          >
                            <ExternalLink size={11} /> Abrir no Google Maps
                          </a>
                        </div>
                        {event.entry.locationText?.trim() ? (
                          <p className="upcoming-loc-text">{event.entry.locationText}</p>
                        ) : (
                          event.entry.locationCoords && (
                            <p className="upcoming-loc-text tabular-nums">
                              Pin marcado ({event.entry.locationCoords.lat.toFixed(5)},{' '}
                              {event.entry.locationCoords.lng.toFixed(5)})
                            </p>
                          )
                        )}
                      </div>
                    )}

                    {checklist.length > 0 && (
                      <div className="upcoming-check-summary tabular-nums">
                        <Check size={12} /> Checklist: {doneCount}/{checklist.length} concluídos
                      </div>
                    )}

                    {event.entry.notes.trim() ? (
                      <button
                        type="button"
                        className={`upcoming-notes-box expandable ${notesExpanded ? 'expanded' : ''}`}
                        onClick={() => setNotesExpanded((v) => !v)}
                      >
                        <span className="upcoming-notes-label">
                          <FileText size={12} /> Notas rápidas (toque para {notesExpanded ? 'recolher' : 'expandir'})
                        </span>
                        <p>{event.entry.notes}</p>
                      </button>
                    ) : (
                      <div className="upcoming-notes-empty">Sem notas rápidas adicionadas.</div>
                    )}
                  </div>
                </div>

                <div className="popup-footer-single" style={{ marginTop: 10 }}>
                  <button type="button" className="secondary-button" onClick={onClose}>
                    Fechar
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      <Lightbox
        open={lightboxOpen}
        images={imageUrls}
        initialIndex={0}
        onClose={() => setLightboxOpen(false)}
        onDownload={(idx) => void handleDownloadLightboxPhoto(idx)}
      />
    </>
  );
}
