import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, ChevronUp, Clock, X } from 'lucide-react';
import { useBackHandler } from '../backStack';

type LiquidTimePickerProps = {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  label?: string;
  placeholder?: string;
};

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const QUICK_MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

function parseTime(val: string): { h: number; m: number } {
  const [hh, mm] = (val || '').split(':').map(Number);
  return {
    h: Number.isFinite(hh) && hh >= 0 && hh <= 23 ? hh : 8,
    m: Number.isFinite(mm) && mm >= 0 && mm <= 59 ? mm : 0,
  };
}

function fmt(n: number): string {
  return String(n).padStart(2, '0');
}

export function LiquidTimePicker({
  value,
  onChange,
  disabled = false,
  label = 'Definir horário',
  placeholder = '--:--',
}: LiquidTimePickerProps) {
  const [open, setOpen] = useState(false);
  const initial = parseTime(value);
  const [hour, setHour] = useState(initial.h);
  const [minute, setMinute] = useState(initial.m);

  useBackHandler(open, () => setOpen(false));

  useEffect(() => {
    if (open) {
      const p = parseTime(value);
      setHour(p.h);
      setMinute(p.m);
    }
  }, [open, value]);

  function stepHour(delta: number) {
    setHour((prev) => (prev + delta + 24) % 24);
  }

  function stepMinute(delta: number) {
    setMinute((prev) => (prev + delta + 60) % 60);
  }

  function confirm() {
    onChange(`${fmt(hour)}:${fmt(minute)}`);
    setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        className={`liquid-time-trigger tabular-nums ${disabled ? 'is-disabled' : ''}`}
        disabled={disabled}
        onClick={() => !disabled && setOpen(true)}
      >
        <span className="ltt-value">{value || placeholder}</span>
        <Clock size={13} className="ltt-icon" />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                className="popup-backdrop z-top-max"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
                onClick={() => setOpen(false)}
              >
                <motion.div
                  className="glass-popup time-picker-popup glass-panel"
                  initial={{ opacity: 0, scale: 0.94, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 8 }}
                  transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="popup-header">
                    <div>
                      <span className="eyebrow">RELÓGIO DIGITAL LIQUID GLASS</span>
                      <h3>{label}</h3>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setOpen(false)}
                      aria-label="Fechar relógio"
                    >
                      <X size={19} />
                    </button>
                  </header>

                  {/* Visor digital translúcido tecnológico */}
                  <div className="tp-digital-stage">
                    <div className="tp-drum-col">
                      <button
                        type="button"
                        className="tp-step-btn"
                        onClick={() => stepHour(1)}
                        aria-label="Aumentar hora"
                      >
                        <ChevronUp size={18} />
                      </button>
                      <div className="tp-digit-card tabular-nums">
                        <span className="tp-digit-label">HORA</span>
                        <motion.strong
                          key={hour}
                          initial={{ y: -8, opacity: 0.3 }}
                          animate={{ y: 0, opacity: 1 }}
                          transition={{ duration: 0.12 }}
                        >
                          {fmt(hour)}
                        </motion.strong>
                      </div>
                      <button
                        type="button"
                        className="tp-step-btn"
                        onClick={() => stepHour(-1)}
                        aria-label="Diminuir hora"
                      >
                        <ChevronDown size={18} />
                      </button>
                    </div>

                    <span className="tp-colon">:</span>

                    <div className="tp-drum-col">
                      <button
                        type="button"
                        className="tp-step-btn"
                        onClick={() => stepMinute(1)}
                        aria-label="Aumentar minuto"
                      >
                        <ChevronUp size={18} />
                      </button>
                      <div className="tp-digit-card tabular-nums">
                        <span className="tp-digit-label">MIN</span>
                        <motion.strong
                          key={minute}
                          initial={{ y: -8, opacity: 0.3 }}
                          animate={{ y: 0, opacity: 1 }}
                          transition={{ duration: 0.12 }}
                        >
                          {fmt(minute)}
                        </motion.strong>
                      </div>
                      <button
                        type="button"
                        className="tp-step-btn"
                        onClick={() => stepMinute(-1)}
                        aria-label="Diminuir minuto"
                      >
                        <ChevronDown size={18} />
                      </button>
                    </div>
                  </div>

                  {/* Grade rápida de Horas (00–23) */}
                  <div className="tp-section-label">HORAS</div>
                  <div className="tp-hours-grid tabular-nums">
                    {HOURS.map((h) => (
                      <button
                        type="button"
                        key={h}
                        className={`tp-cell ${hour === h ? 'active' : ''}`}
                        onClick={() => setHour(h)}
                      >
                        {fmt(h)}
                      </button>
                    ))}
                  </div>

                  {/* Grade rápida de Minutos (de 5 em 5 + ajuste fino nas setas acima) */}
                  <div className="tp-section-label">MINUTOS (ajuste fino de 1 min nas setas acima)</div>
                  <div className="tp-mins-grid tabular-nums">
                    {QUICK_MINUTES.map((m) => (
                      <button
                        type="button"
                        key={m}
                        className={`tp-cell ${minute === m ? 'active' : ''}`}
                        onClick={() => setMinute(m)}
                      >
                        :{fmt(m)}
                      </button>
                    ))}
                  </div>

                  <footer className="modal-footer sticky-footer">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => setOpen(false)}
                    >
                      Cancelar
                    </button>
                    <button type="button" className="primary-button" onClick={confirm}>
                      <Check size={15} /> Confirmar {fmt(hour)}:{fmt(minute)}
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
