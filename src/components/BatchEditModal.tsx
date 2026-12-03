import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Camera, Check, ChevronLeft, ImagePlus, Layers3, MapPin, Trash2, X } from 'lucide-react';
import {
  LocationCoords,
  MAX_PHOTOS_PER_SHIFT,
  PaymentStatus,
  Shift,
  ThemeMode,
  shiftStyle,
} from '../types';
import { useBackHandler } from '../backStack';
import { LiquidTimePicker } from './LiquidTimePicker';
import { ShiftIcon } from './ShiftIcon';
import { LocationMapModal } from './LocationMapModal';

export type BatchPayload = {
  shiftIds: string[];
  title: string;
  notes: string;
  locationText: string;
  locationCoords?: LocationCoords;
  value: number;
  cost: number;
  paymentStatus: PaymentStatus;
  eventTime: string;
  alarm: boolean;
  alarmTime: string;
  files: File[];
};

type BatchEditModalProps = {
  open: boolean;
  selectedDatesCount: number;
  shifts: Shift[];
  theme: ThemeMode;
  onClose: () => void;
  onApply: (payload: BatchPayload) => void;
};

export function BatchEditModal({
  open,
  selectedDatesCount,
  shifts,
  theme,
  onClose,
  onApply,
}: BatchEditModalProps) {
  const [step, setStep] = useState<'select-shifts' | 'name-batch'>('select-shifts');
  const [selectedShiftIds, setSelectedShiftIds] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [locationText, setLocationText] = useState('');
  const [locationCoords, setLocationCoords] = useState<LocationCoords | undefined>(undefined);
  const [mapOpen, setMapOpen] = useState(false);
  const [value, setValue] = useState('');
  const [cost, setCost] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('paid');
  const [eventTime, setEventTime] = useState('');
  const [alarm, setAlarm] = useState(false);
  const [alarmTime, setAlarmTime] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  useBackHandler(open && !mapOpen, () => {
    if (step === 'name-batch') setStep('select-shifts');
    else onClose();
  });

  useEffect(() => {
    if (open) {
      setStep('select-shifts');
      setSelectedShiftIds([]);
      setTitle('');
      setNotes('');
      setLocationText('');
      setLocationCoords(undefined);
      setMapOpen(false);
      setValue('');
      setCost('');
      setPaymentStatus('paid');
      setEventTime('');
      setAlarm(false);
      setAlarmTime('');
      setFiles([]);
    }
  }, [open]);

  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  function toggleShift(id: string) {
    setSelectedShiftIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleAddFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setFiles((prev) => [...prev, ...Array.from(fileList)].slice(0, MAX_PHOTOS_PER_SHIFT));
  }

  function handleSubmit() {
    if (selectedShiftIds.length === 0) return;
    onApply({
      shiftIds: selectedShiftIds,
      title: title.trim(),
      notes: notes.trim(),
      locationText: locationText.trim(),
      locationCoords,
      value: Number(value || 0),
      cost: Number(cost || 0),
      paymentStatus,
      eventTime,
      alarm,
      alarmTime,
      files,
    });
  }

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
              transition={{ duration: 0.14 }}
              onClick={onClose}
            >
              <motion.div
                className="glass-popup batch-modal glass-panel"
                initial={{ opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 8 }}
                transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
              >
                <header className="popup-header">
                  <div>
                    {step === 'name-batch' ? (
                      <button
                        type="button"
                        className="back-link"
                        onClick={() => setStep('select-shifts')}
                      >
                        <ChevronLeft size={14} /> Escolher turnos
                      </button>
                    ) : (
                      <span className="eyebrow">
                        EDITAR EM LOTE · {selectedDatesCount}{' '}
                        {selectedDatesCount === 1 ? 'DIA' : 'DIAS'}
                      </span>
                    )}
                    <h3>
                      {step === 'select-shifts'
                        ? 'Aplicar turnos selecionados'
                        : 'Nomear em lote os turnos aplicados'}
                    </h3>
                  </div>
                  <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar">
                    <X size={19} />
                  </button>
                </header>

                <div className="popup-body-fit">
                  {step === 'select-shifts' ? (
                    <div>
                      <p className="popup-subtitle">
                        Toque em um ou mais turnos para aplicar nos {selectedDatesCount} dias marcados:
                      </p>
                      <div className="batch-shift-grid">
                        {shifts.map((shift) => {
                          const chosen = selectedShiftIds.includes(shift.id);
                          return (
                            <button
                              type="button"
                              key={shift.id}
                              className={`batch-shift-card ${chosen ? 'chosen' : ''}`}
                              style={shiftStyle(shift.color, theme)}
                              onClick={() => toggleShift(shift.id)}
                            >
                              <span className="slot-color" />
                              <div className="batch-shift-info">
                                <strong className="inline-flex items-center gap-1">
                                  <ShiftIcon icon={shift.icon} size={12} /> {shift.name}
                                </strong>
                                <small className="tabular-nums">
                                  {shift.start} — {shift.end}
                                </small>
                              </div>
                              <span className={`batch-check-circle ${chosen ? 'on' : ''}`}>
                                {chosen && (
                                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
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
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="compact-form-stack">
                      <div className="batch-selected-pills">
                        <Layers3 size={13} />
                        {selectedShiftIds.map((id) => {
                          const s = shifts.find((item) => item.id === id);
                          if (!s) return null;
                          return (
                            <span key={id} className="mini-shift-pill" style={shiftStyle(s.color, theme)}>
                              {s.name}
                            </span>
                          );
                        })}
                      </div>

                      <label>
                        Nome do evento (opcional)
                        <input
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="Deixe vazio para só aplicar os turnos..."
                        />
                      </label>

                      <label>
                        Localização (opcional · digite ou marque no mapa)
                        <div className="location-input-row">
                          <textarea
                            rows={2}
                            value={locationText}
                            onChange={(e) => setLocationText(e.target.value)}
                            placeholder="Endereço, ponto de referência..."
                          />
                          <button
                            type="button"
                            className={`map-pin-trigger-btn ${locationCoords ? 'has-pin' : ''}`}
                            onClick={() => setMapOpen(true)}
                            title="Escolher local no mapa"
                          >
                            <MapPin size={16} />
                            <span>Mapa</span>
                          </button>
                        </div>
                      </label>

                      <label>
                        Notas rápidas (opcional)
                        <input
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Observações..."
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
                            value={value}
                            onChange={(e) => setValue(e.target.value)}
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
                            value={cost}
                            onChange={(e) => setCost(e.target.value)}
                            placeholder="R$ 0"
                          />
                        </label>
                      </div>

                      <div className="form-grid compact-grid">
                        <label>
                          Horário do evento
                          <LiquidTimePicker
                            value={eventTime}
                            onChange={setEventTime}
                            label="Horário do evento"
                            placeholder="Padrão"
                          />
                        </label>
                        <label>
                          Despertar às
                          <LiquidTimePicker
                            value={alarmTime}
                            onChange={setAlarmTime}
                            disabled={!alarm}
                            label="Horário do alarme"
                          />
                        </label>
                      </div>

                      <div className="form-grid compact-grid">
                        <label className="alarm-field">
                          <span className="inline-flex items-center gap-1">
                            <Bell size={12} /> Alarme
                          </span>
                          <button
                            type="button"
                            className={`toggle ${alarm ? 'on' : ''}`}
                            onClick={() => {
                              const next = !alarm;
                              setAlarm(next);
                              if (next && !alarmTime) setAlarmTime(eventTime || '07:00');
                            }}
                          >
                            <span />
                          </button>
                        </label>
                        <div className="pay-status-segment">
                          {(['paid', 'pending', 'deposit'] as PaymentStatus[]).map((st) => (
                            <button
                              type="button"
                              key={st}
                              className={`pay-seg-btn ${paymentStatus === st ? `active status-${st}` : ''}`}
                              onClick={() => setPaymentStatus(st)}
                            >
                              {st === 'paid' ? 'Pago' : st === 'pending' ? 'Pend.' : 'Sinal'}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="media-row compact-media">
                        {previews.length > 0 ? (
                          <div className="photo-stack-mini">
                            <img src={previews[0]} alt="Capa lote" />
                            {previews.length > 1 && <span>+{previews.length - 1}</span>}
                          </div>
                        ) : (
                          <span className="empty-thumb sm">
                            <ImagePlus size={15} />
                          </span>
                        )}
                        <label className="upload-button sm">
                          <ImagePlus size={14} /> Galeria ({files.length}/{MAX_PHOTOS_PER_SHIFT})
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={(e) => {
                              handleAddFiles(e.target.files);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <label className="upload-button sm">
                          <Camera size={14} /> Câmera
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={(e) => {
                              handleAddFiles(e.target.files);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {files.length > 0 && (
                          <button
                            type="button"
                            className="danger-link"
                            onClick={() => setFiles([])}
                            aria-label="Remover fotos"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <footer className="modal-footer sticky-footer">
                  {step === 'select-shifts' ? (
                    <>
                      <button type="button" className="secondary-button" onClick={onClose}>
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="primary-button"
                        disabled={selectedShiftIds.length === 0}
                        onClick={() => setStep('name-batch')}
                      >
                        Continuar ({selectedShiftIds.length})
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => setStep('select-shifts')}
                      >
                        Voltar
                      </button>
                      <button type="button" className="primary-button" onClick={handleSubmit}>
                        <Check size={16} /> OK · Aplicar tudo
                      </button>
                    </>
                  )}
                </footer>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      <LocationMapModal
        open={mapOpen}
        initialCoords={locationCoords}
        initialText={locationText}
        onClose={() => setMapOpen(false)}
        onConfirm={(coords, suggested) => {
          setLocationCoords(coords);
          if (suggested && !locationText.trim()) setLocationText(suggested);
        }}
      />
    </>
  );
}
