import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Layers3,
  Pencil,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  APP_VERSION,
  DEFAULT_SHIFT_IDS,
  PALETTES,
  Shift,
  ThemeMode,
  makeShortName,
  normalizeHex,
  shiftStyle,
} from '../types';
import { useBackHandler } from '../backStack';
import { LiquidTimePicker } from './LiquidTimePicker';
import { SHIFT_ICON_LIST, ShiftIcon } from './ShiftIcon';

type ShiftSettingsProps = {
  shifts: Shift[];
  theme: ThemeMode;
  setShifts: (shifts: Shift[]) => void;
  onOpenSettingsHub: () => void;
};

export function ShiftSettings({
  shifts,
  theme,
  setShifts,
  onOpenSettingsHub,
}: ShiftSettingsProps) {
  const [modalDraft, setModalDraft] = useState<{ shift: Shift; isNew: boolean } | null>(null);
  const [shakeName, setShakeName] = useState(false);

  useBackHandler(Boolean(modalDraft), () => setModalDraft(null));

  function startEdit(shift: Shift) {
    setModalDraft({ shift: { ...shift }, isNew: false });
  }

  function startCreate() {
    const item: Shift = {
      id: `turno-${Date.now()}`,
      name: '',
      short: '',
      color: PALETTES[shifts.length % PALETTES.length],
      icon: 'star',
      start: '09:00',
      end: '17:00',
    };
    setModalDraft({ shift: item, isNew: true });
  }

  function saveDraft() {
    if (!modalDraft) return;
    const { shift, isNew } = modalDraft;
    if (isNew && !shift.name.trim()) {
      setShakeName(true);
      window.setTimeout(() => setShakeName(false), 380);
      return;
    }
    const cleanName = shift.name.trim() || 'Turno Extra';
    const finalized: Shift = {
      ...shift,
      name: cleanName,
      short: shift.short.trim() || makeShortName(cleanName),
      color: normalizeHex(shift.color),
    };
    if (isNew) setShifts([...shifts, finalized]);
    else setShifts(shifts.map((item) => (item.id === finalized.id ? finalized : item)));
    setModalDraft(null);
  }

  function removeShift(id: string) {
    if ((DEFAULT_SHIFT_IDS as readonly string[]).includes(id)) return;
    setShifts(shifts.filter((item) => item.id !== id));
    setModalDraft(null);
  }

  function move(id: string, direction: number) {
    const index = shifts.findIndex((s) => s.id === id);
    const next = index + direction;
    if (next < 0 || next >= shifts.length) return;
    const list = [...shifts];
    [list[index], list[next]] = [list[next], list[index]];
    setShifts(list);
  }

  return (
    <>
      <div className="settings-page zero-scroll-pane">
        <section className="glass-panel settings-hero compact">
          <div className="hero-orb">
            <Layers3 size={20} />
          </div>
          <div className="settings-hero-copy">
            <span className="eyebrow">PERSONALIZE · v{APP_VERSION}</span>
            <h2>Seus turnos</h2>
          </div>
          <div className="settings-hero-btns">
            <button
              type="button"
              className="secondary-button sm"
              onClick={onOpenSettingsHub}
            >
              <SlidersHorizontal size={14} /> Ajustes
            </button>
            <button type="button" className="primary-button sm" onClick={startCreate}>
              <Plus size={15} /> Novo
            </button>
          </div>
        </section>

        <div className="settings-list fit-shifts-list">
          {shifts.map((shift, index) => (
            <section className="glass-panel shift-setting compact" key={shift.id}>
              <div className="setting-swatch sm" style={shiftStyle(shift.color, theme)}>
                <ShiftIcon icon={shift.icon} size={16} />
                <span>{shift.short}</span>
              </div>
              <div className="setting-info">
                <strong>{shift.name}</strong>
                <span className="tabular-nums">
                  {shift.start} — {shift.end}
                </span>
              </div>
              <div className="reorder">
                <button
                  type="button"
                  onClick={() => move(shift.id, -1)}
                  disabled={index === 0}
                  aria-label="Mover para cima"
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => move(shift.id, 1)}
                  disabled={index === shifts.length - 1}
                  aria-label="Mover para baixo"
                >
                  <ArrowDown size={15} />
                </button>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => startEdit(shift)}
                aria-label={`Editar ${shift.name}`}
              >
                <Pencil size={15} />
              </button>
            </section>
          ))}
        </div>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {modalDraft && (
              <motion.div
                className="popup-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setModalDraft(null)}
              >
                <motion.div
                  className="glass-popup shift-edit-popup glass-panel"
                  initial={{ opacity: 0, scale: 0.94, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 8 }}
                  transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="popup-header">
                    <div>
                      <span className="eyebrow">CONFIGURAR TURNO</span>
                      <h3>{modalDraft.isNew ? 'Criar novo turno' : modalDraft.shift.name}</h3>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setModalDraft(null)}
                    >
                      <X size={19} />
                    </button>
                  </header>

                  <div className="popup-body-fit">
                    <div className="compact-form-stack">
                      <div className={`form-grid compact-grid ${shakeName ? 'ios-shake' : ''}`}>
                        <label>
                          Nome
                          <input
                            value={modalDraft.shift.name}
                            onChange={(e) =>
                              setModalDraft({
                                ...modalDraft,
                                shift: { ...modalDraft.shift, name: e.target.value },
                              })
                            }
                            placeholder="Ex: Extra, Plantão..."
                          />
                        </label>
                        <label>
                          Sigla
                          <input
                            value={modalDraft.shift.short}
                            onChange={(e) =>
                              setModalDraft({
                                ...modalDraft,
                                shift: { ...modalDraft.shift, short: e.target.value },
                              })
                            }
                            placeholder="Ex: Ext."
                            maxLength={7}
                          />
                        </label>
                      </div>

                      <div className="form-grid compact-grid">
                        <label>
                          Início
                          <LiquidTimePicker
                            value={modalDraft.shift.start}
                            onChange={(t) =>
                              setModalDraft({
                                ...modalDraft,
                                shift: { ...modalDraft.shift, start: t },
                              })
                            }
                            label="Início do turno"
                          />
                        </label>
                        <label>
                          Fim
                          <LiquidTimePicker
                            value={modalDraft.shift.end}
                            onChange={(t) =>
                              setModalDraft({
                                ...modalDraft,
                                shift: { ...modalDraft.shift, end: t },
                              })
                            }
                            label="Fim do turno"
                          />
                        </label>
                      </div>

                      <label>
                        Ícone do turno
                        <div className="icon-picker-grid">
                          {SHIFT_ICON_LIST.map((ic) => (
                            <button
                              type="button"
                              key={ic.id}
                              className={`icon-pick-btn ${modalDraft.shift.icon === ic.id ? 'active' : ''}`}
                              onClick={() =>
                                setModalDraft({
                                  ...modalDraft,
                                  shift: { ...modalDraft.shift, icon: ic.id },
                                })
                              }
                              title={ic.label}
                            >
                              <ShiftIcon icon={ic.id} size={15} />
                            </button>
                          ))}
                        </div>
                      </label>

                      <label>
                        Cor do vidro (roda livre)
                        <div className="color-picker">
                          <div className="color-wheel">
                            <input
                              type="color"
                              value={normalizeHex(modalDraft.shift.color)}
                              onChange={(e) =>
                                setModalDraft({
                                  ...modalDraft,
                                  shift: { ...modalDraft.shift, color: e.target.value },
                                })
                              }
                              aria-label="Escolher qualquer cor"
                            />
                            <span
                              className="color-wheel-center"
                              style={{ background: normalizeHex(modalDraft.shift.color) }}
                            />
                          </div>
                          <div>
                            <strong className="tabular-nums">
                              {normalizeHex(modalDraft.shift.color)}
                            </strong>
                            <input
                              className="hex-input tabular-nums"
                              value={modalDraft.shift.color}
                              onChange={(e) =>
                                setModalDraft({
                                  ...modalDraft,
                                  shift: { ...modalDraft.shift, color: e.target.value },
                                })
                              }
                              placeholder="#FFFFFF"
                            />
                          </div>
                        </div>
                        <div className="color-options">
                          {PALETTES.map((color) => (
                            <button
                              type="button"
                              key={color}
                              style={{ background: color }}
                              className={
                                normalizeHex(modalDraft.shift.color) === color ? 'chosen' : ''
                              }
                              onClick={() =>
                                setModalDraft({
                                  ...modalDraft,
                                  shift: { ...modalDraft.shift, color },
                                })
                              }
                            >
                              {normalizeHex(modalDraft.shift.color) === color && (
                                <Check size={14} color="#20252d" />
                              )}
                            </button>
                          ))}
                        </div>
                      </label>
                    </div>
                  </div>

                  <footer className="modal-footer sticky-footer">
                    {!modalDraft.isNew &&
                    !(DEFAULT_SHIFT_IDS as readonly string[]).includes(modalDraft.shift.id) ? (
                      <button
                        type="button"
                        className="danger-glass-btn"
                        onClick={() => removeShift(modalDraft.shift.id)}
                      >
                        <Trash2 size={14} /> Excluir
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => setModalDraft(null)}
                      >
                        Cancelar
                      </button>
                    )}
                    <button type="button" className="primary-button" onClick={saveDraft}>
                      <Save size={15} /> Salvar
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
