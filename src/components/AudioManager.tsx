import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Download, Mic, Pause, Pencil, Play, Plus, Square, Trash2, Volume2, X } from 'lucide-react';
import {
  AUDIO_SPEEDS,
  AudioNote,
  MAX_AUDIOS_PER_SHIFT,
  formatDuration,
} from '../types';
import { loadAudioBlob, loadAudioUrl, revokeIfBlobUrl } from '../storage';
import { downloadMediaToDevice } from '../nativeAlarm';
import { useBackHandler } from '../backStack';

const FALLBACK_WAVE = [
  28, 52, 42, 74, 88, 60, 38, 66, 94, 78, 48, 84, 58, 40, 72, 92, 64, 46, 80, 62, 36, 70, 86, 54,
  44, 76, 68, 34,
];

function resamplePeaks(raw: number[], targetLen = 28): number[] {
  if (raw.length === 0) return FALLBACK_WAVE;
  const out: number[] = [];
  for (let i = 0; i < targetLen; i++) {
    const start = Math.floor((i * raw.length) / targetLen);
    const end = Math.max(start + 1, Math.floor(((i + 1) * raw.length) / targetLen));
    let sum = 0;
    for (let j = start; j < end && j < raw.length; j++) sum += raw[j];
    const avg = sum / Math.max(1, end - start);
    out.push(Math.min(100, Math.max(18, Math.round(avg))));
  }
  return out;
}

/* ==================== POP-UP GRAVADOR (PRIORIDADE: MP4 -> M4A -> WEBM) ==================== */
type AudioRecorderPopupProps = {
  open: boolean;
  shiftName: string;
  currentCount: number;
  onClose: () => void;
  onRecorded: (blob: Blob, durationSec: number, peaks: number[]) => void;
};

export function AudioRecorderPopup({
  open,
  shiftName,
  currentCount,
  onClose,
  onRecorded,
}: AudioRecorderPopupProps) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const peaksRef = useRef<number[]>([]);
  const startMsRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  useBackHandler(open, () => {
    cleanupStream();
    setRecording(false);
    onClose();
  });

  useEffect(() => {
    if (!open) {
      cleanupStream();
      setRecording(false);
      setElapsed(0);
      setVoiceLevel(0);
      setErrorMsg('');
    }
    return () => cleanupStream();
  }, [open]);

  function cleanupStream() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignora
      }
    }
    mediaRecorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  /** Prioridade exata solicitada: MP4 -> M4A/AAC -> WEBM */
  function pickMimeType(): string {
    const candidates = [
      'audio/mp4;codecs=mp4a.40.2',
      'audio/mp4',
      'audio/x-m4a',
      'audio/aac',
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
    ];
    if (typeof MediaRecorder === 'undefined') return '';
    return candidates.find((c) => MediaRecorder.isTypeSupported(c)) ?? '';
  }

  async function startRecording() {
    setErrorMsg('');
    if (currentCount >= MAX_AUDIOS_PER_SHIFT) {
      setErrorMsg(`Limite de ${MAX_AUDIOS_PER_SHIFT} áudios neste turno atingido.`);
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Microfone indisponível neste dispositivo.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      peaksRef.current = [];

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        let sampleTick = 0;

        const measure = () => {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / Math.max(1, data.length);
          const norm = Math.min(1, avg / 90);
          setVoiceLevel(norm);
          sampleTick++;
          if (sampleTick % 4 === 0) {
            peaksRef.current.push(Math.min(100, Math.max(18, Math.round(norm * 100))));
          }
          rafRef.current = requestAnimationFrame(measure);
        };
        rafRef.current = requestAnimationFrame(measure);
      } catch {
        // Fallback sem WebAudio
      }

      const mimeType = pickMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const durSec = Math.max(1, Math.round((Date.now() - startMsRef.current) / 1000));
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const finalBlob = new Blob(chunksRef.current, { type: finalMime });
        const capturedPeaks = resamplePeaks(peaksRef.current, 28);
        if (rafRef.current) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        if (audioCtxRef.current) {
          void audioCtxRef.current.close().catch(() => undefined);
          audioCtxRef.current = null;
        }
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        setVoiceLevel(0);
        if (finalBlob.size > 0) {
          onRecorded(finalBlob, durSec, capturedPeaks);
        }
      };

      startMsRef.current = Date.now();
      setElapsed(0);
      setRecording(true);
      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        setElapsed(Math.floor((Date.now() - startMsRef.current) / 1000));
      }, 250);
    } catch {
      setErrorMsg('Permita o acesso ao microfone para gravar seu lembrete em áudio.');
    }
  }

  function stopAndSave() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="popup-backdrop z-top"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={() => {
            if (!recording) onClose();
          }}
        >
          <motion.div
            className="glass-popup audio-recorder-popup glass-panel"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="popup-header">
              <div>
                <span className="eyebrow">GRAVADOR DE ÁUDIO · {shiftName}</span>
                <h3>
                  Lembrete em voz ({currentCount}/{MAX_AUDIOS_PER_SHIFT})
                </h3>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => {
                  cleanupStream();
                  setRecording(false);
                  onClose();
                }}
                aria-label="Fechar gravador"
              >
                <X size={19} />
              </button>
            </header>

            <div className="recorder-stage">
              <div className={`recorder-orb ${recording ? 'active' : ''}`}>
                <span
                  className="recorder-voice-halo"
                  style={{
                    transform: `scale(${recording ? 1 + voiceLevel * 0.65 : 0.9})`,
                    opacity: recording ? 0.25 + voiceLevel * 0.55 : 0,
                  }}
                />
                <span className="recorder-ring r1" />
                <span className="recorder-ring r2" />
                <button
                  type="button"
                  className={`recorder-main-btn morph-btn ${recording ? 'stop' : 'start'}`}
                  onClick={() => (recording ? stopAndSave() : void startRecording())}
                  aria-label={recording ? 'Parar e salvar gravação' : 'Iniciar gravação'}
                >
                  {recording ? <Square size={24} fill="currentColor" /> : <Mic size={28} />}
                </button>
              </div>

              <div className="recorder-timer tabular-nums">{formatDuration(elapsed)}</div>
              <p className="recorder-sub">
                {recording
                  ? 'Gravando sem limite de tempo · Toque no botão para salvar'
                  : 'Toque uma vez no microfone para começar a gravar'}
              </p>

              {errorMsg && <div className="recorder-error">{errorMsg}</div>}
            </div>

            <div className="popup-footer-single">
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  cleanupStream();
                  setRecording(false);
                  onClose();
                }}
              >
                Cancelar
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

/* ==================== POP-UP PLAYER WHATSAPP + DOWNLOAD ORIGINAL ==================== */
type AudioPlayerPopupProps = {
  open: boolean;
  shiftName: string;
  audios: AudioNote[];
  initialIndex: number;
  onClose: () => void;
  onDelete: (audioId: string) => void;
  onRename: (audioId: string, label: string) => void;
  onRequestRecord: () => void;
  onNotify?: (msg: string) => void;
};

export function AudioPlayerPopup({
  open,
  shiftName,
  audios,
  initialIndex,
  onClose,
  onDelete,
  onRename,
  onRequestRecord,
  onNotify,
}: AudioPlayerPopupProps) {
  const [activeIdx, setActiveIdx] = useState(initialIndex);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameText, setRenameText] = useState('');

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const currentUrlRef = useRef<string | undefined>(undefined);

  useBackHandler(open, onClose);

  const safeIdx = Math.min(Math.max(0, activeIdx), Math.max(0, audios.length - 1));
  const currentAudio = audios[safeIdx] ?? null;
  const speed = AUDIO_SPEEDS[speedIdx];
  const waveBars =
    currentAudio?.peaks && currentAudio.peaks.length >= 10 ? currentAudio.peaks : FALLBACK_WAVE;

  useEffect(() => {
    if (open) {
      setActiveIdx(Math.min(Math.max(0, initialIndex), Math.max(0, audios.length - 1)));
      setRenaming(false);
    }
  }, [open, initialIndex, audios.length]);

  useEffect(() => {
    let active = true;
    setPlaying(false);
    setCurrentTime(0);
    setRenaming(false);
    setDuration(currentAudio?.duration ?? 0);

    if (!open || !currentAudio) {
      revokeIfBlobUrl(currentUrlRef.current);
      currentUrlRef.current = undefined;
      setAudioUrl(null);
      return;
    }

    void loadAudioUrl(currentAudio.key).then((url) => {
      if (!active) {
        revokeIfBlobUrl(url);
        return;
      }
      revokeIfBlobUrl(currentUrlRef.current);
      currentUrlRef.current = url;
      setAudioUrl(url ?? null);
    });

    return () => {
      active = false;
      revokeIfBlobUrl(currentUrlRef.current);
      currentUrlRef.current = undefined;
    };
  }, [open, currentAudio?.key]);

  useEffect(() => {
    if (audioElRef.current) audioElRef.current.playbackRate = speed;
  }, [speed, audioUrl]);

  function togglePlay() {
    const el = audioElRef.current;
    if (!el || !audioUrl) return;
    if (el.paused) {
      el.playbackRate = speed;
      void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    } else {
      el.pause();
      setPlaying(false);
    }
  }

  function cycleSpeed() {
    setSpeedIdx((prev) => (prev + 1) % AUDIO_SPEEDS.length);
  }

  function seekByClientX(clientX: number) {
    const track = trackRef.current;
    const el = audioElRef.current;
    if (!track || !el) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    if (total > 0) {
      const target = ratio * total;
      el.currentTime = target;
      setCurrentTime(target);
    }
  }

  function onTrackPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    setScrubbing(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignora
    }
    seekByClientX(e.clientX);
  }

  function onTrackPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!scrubbing) return;
    seekByClientX(e.clientX);
  }

  function onTrackPointerUp() {
    setScrubbing(false);
  }

  function commitRename() {
    if (!currentAudio) return;
    onRename(currentAudio.id, renameText.trim());
    setRenaming(false);
  }

  async function handleDownloadCurrentAudio() {
    if (!currentAudio) return;
    const blob = await loadAudioBlob(currentAudio.key);
    if (!blob) {
      onNotify?.('Não foi possível ler o arquivo de áudio');
      return;
    }
    const baseName = `SmartAgenda_${currentAudio.label || `Audio_${safeIdx + 1}`}`;
    const res = await downloadMediaToDevice(blob, baseName, 'audio');
    if (res.saved) {
      onNotify?.(`Áudio salvo: ${res.fileName}`);
    }
  }

  if (typeof document === 'undefined') return null;
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="popup-backdrop z-top"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
        >
          <motion.div
            className="glass-popup audio-player-popup glass-panel"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="popup-header">
              <div>
                <span className="eyebrow">NOTAS DE ÁUDIO · {shiftName}</span>
                <h3>
                  {audios.length} de {MAX_AUDIOS_PER_SHIFT} áudios
                </h3>
              </div>
              <div className="popup-header-actions">
                {currentAudio && (
                  <button
                    type="button"
                    className="icon-button sm"
                    onClick={() => void handleDownloadCurrentAudio()}
                    aria-label="Baixar áudio na memória do celular"
                    title="Baixar áudio no formato original"
                  >
                    <Download size={16} />
                  </button>
                )}
                {audios.length < MAX_AUDIOS_PER_SHIFT && (
                  <button
                    type="button"
                    className="mini-glass-btn accent"
                    onClick={() => {
                      onClose();
                      onRequestRecord();
                    }}
                  >
                    <Plus size={14} /> Gravar
                  </button>
                )}
                <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar">
                  <X size={19} />
                </button>
              </div>
            </header>

            {audios.length > 0 && currentAudio ? (
              <>
                <audio
                  ref={audioElRef}
                  src={audioUrl ?? undefined}
                  preload="metadata"
                  onLoadedMetadata={(e) => {
                    const d = e.currentTarget.duration;
                    if (Number.isFinite(d) && d > 0) setDuration(d);
                    e.currentTarget.playbackRate = speed;
                  }}
                  onTimeUpdate={(e) => {
                    if (!scrubbing) setCurrentTime(e.currentTarget.currentTime);
                  }}
                  onEnded={() => {
                    setPlaying(false);
                    setCurrentTime(0);
                  }}
                />

                <div className="audio-chip-strip">
                  <AnimatePresence initial={false}>
                    {audios.map((a, idx) => (
                      <motion.button
                        layout
                        type="button"
                        key={a.id}
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.75 }}
                        transition={{ duration: 0.16 }}
                        className={`audio-select-chip ${idx === safeIdx ? 'active' : ''}`}
                        onClick={() => setActiveIdx(idx)}
                      >
                        <Volume2 size={12} /> {a.label || `Áudio ${idx + 1}`}
                      </motion.button>
                    ))}
                  </AnimatePresence>
                </div>

                <div className="audio-rename-row">
                  {renaming ? (
                    <>
                      <input
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        placeholder="Ex: Briefing, Portão..."
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename();
                        }}
                      />
                      <button type="button" className="primary-button sm" onClick={commitRename}>
                        <Check size={14} />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="audio-current-name">
                        {currentAudio.label || `Áudio ${safeIdx + 1}`}
                      </span>
                      <button
                        type="button"
                        className="audio-rename-btn"
                        onClick={() => {
                          setRenameText(currentAudio.label || '');
                          setRenaming(true);
                        }}
                      >
                        <Pencil size={12} /> Renomear
                      </button>
                    </>
                  )}
                </div>

                <div className="wa-player-box">
                  <button
                    type="button"
                    className="wa-play-btn"
                    onClick={togglePlay}
                    disabled={!audioUrl}
                    aria-label={playing ? 'Pausar' : 'Reproduzir'}
                  >
                    {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                  </button>

                  <div className="wa-track-col">
                    <div
                      ref={trackRef}
                      className="wa-waveform-track"
                      onPointerDown={onTrackPointerDown}
                      onPointerMove={onTrackPointerMove}
                      onPointerUp={onTrackPointerUp}
                      onPointerCancel={onTrackPointerUp}
                      role="slider"
                      aria-label="Posição do áudio"
                      aria-valuemin={0}
                      aria-valuemax={Math.round(duration)}
                      aria-valuenow={Math.round(currentTime)}
                    >
                      <div className="wa-wave-bars">
                        {waveBars.map((h, i) => {
                          const barRatio = (i + 0.5) / waveBars.length;
                          const filled = barRatio <= progress;
                          return (
                            <span
                              key={i}
                              className={`wa-bar ${filled ? 'filled' : ''}`}
                              style={{ height: `${h}%` }}
                            />
                          );
                        })}
                      </div>
                      <span
                        className={`wa-scrub-thumb ${scrubbing ? 'scrubbing' : ''}`}
                        style={{ left: `${progress * 100}%` }}
                      />
                    </div>
                    <div className="wa-time-row tabular-nums">
                      <span>{formatDuration(currentTime)}</span>
                      <span>{formatDuration(duration)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="wa-speed-btn tabular-nums"
                    onClick={cycleSpeed}
                    title="Alterar velocidade de reprodução"
                  >
                    <motion.span
                      key={speed}
                      initial={{ rotateX: -90, opacity: 0 }}
                      animate={{ rotateX: 0, opacity: 1 }}
                      transition={{ duration: 0.16 }}
                      style={{ display: 'inline-block' }}
                    >
                      {speed}x
                    </motion.span>
                  </button>
                </div>

                <div className="audio-popup-footer">
                  <button
                    type="button"
                    className="danger-glass-btn"
                    onClick={() => {
                      onDelete(currentAudio.id);
                      if (audios.length <= 1) onClose();
                      else setActiveIdx(Math.max(0, safeIdx - 1));
                    }}
                  >
                    <Trash2 size={14} /> Deletar
                  </button>
                  <button type="button" className="secondary-button" onClick={onClose}>
                    Fechar
                  </button>
                </div>
              </>
            ) : (
              <div className="audio-empty-state">
                <p>Nenhum áudio salvo neste turno ainda.</p>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    onClose();
                    onRequestRecord();
                  }}
                >
                  <Mic size={15} /> Gravar primeiro áudio
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
