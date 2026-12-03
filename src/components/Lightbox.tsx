import { useEffect, useRef, useState } from 'react';
import type {
  PointerEvent as ReactPointerEvent,
  Touch as ReactTouch,
  TouchEvent as ReactTouchEvent,
  WheelEvent as ReactWheelEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Download, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useBackHandler } from '../backStack';

type LightboxProps = {
  images: string[];
  initialIndex?: number;
  open: boolean;
  onClose: () => void;
  onDownload?: (index: number) => void;
};

export function Lightbox({ images, initialIndex = 0, open, onClose, onDownload }: LightboxProps) {
  const [index, setIndex] = useState(initialIndex);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragDelta, setDragDelta] = useState({ x: 0, y: 0 });
  const [isInteracting, setIsInteracting] = useState(false);

  const modeRef = useRef<'none' | 'pan' | 'swipe' | 'dismiss' | 'pinch'>('none');
  const startRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const pinchRef = useRef<{ dist: number; scale: number } | null>(null);
  const lastTapRef = useRef(0);

  useBackHandler(open, onClose);

  const safeIndex = Math.min(Math.max(0, index), Math.max(0, images.length - 1));
  const currentSrc = images[safeIndex] ?? null;

  useEffect(() => {
    if (open) {
      setIndex(Math.min(Math.max(0, initialIndex), Math.max(0, images.length - 1)));
      setScale(1);
      setOffset({ x: 0, y: 0 });
      setDragDelta({ x: 0, y: 0 });
    }
  }, [open, initialIndex, images.length]);

  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setDragDelta({ x: 0, y: 0 });
  }, [safeIndex]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === '+' || e.key === '=') applyScale(scale + 0.5);
      else if (e.key === '-') applyScale(scale - 0.5);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function clampScale(next: number) {
    return Math.min(5, Math.max(1, Number(next.toFixed(2))));
  }

  function applyScale(next: number) {
    const clamped = clampScale(next);
    setScale(clamped);
    if (clamped <= 1.01) {
      setScale(1);
      setOffset({ x: 0, y: 0 });
    }
  }

  function resetZoom() {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }

  function toggleDoubleZoom() {
    if (scale > 1.05) resetZoom();
    else {
      setScale(2.5);
      setOffset({ x: 0, y: 0 });
    }
  }

  function goNext() {
    if (images.length > 1 && safeIndex < images.length - 1) setIndex(safeIndex + 1);
  }

  function goPrev() {
    if (images.length > 1 && safeIndex > 0) setIndex(safeIndex - 1);
  }

  function onWheel(e: ReactWheelEvent<HTMLDivElement>) {
    e.preventDefault();
    applyScale(scale + (e.deltaY < 0 ? 0.3 : -0.3));
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch') return;
    setIsInteracting(true);
    startRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
    modeRef.current = scale > 1.02 ? 'pan' : 'swipe';
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignora
    }
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch' || modeRef.current === 'none') return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    if (modeRef.current === 'pan') {
      setOffset({ x: startRef.current.ox + dx, y: startRef.current.oy + dy });
    } else if (modeRef.current === 'swipe') {
      setDragDelta({ x: dx, y: 0 });
    }
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch') return;
    if (modeRef.current === 'swipe') {
      if (dragDelta.x < -60) goNext();
      else if (dragDelta.x > 60) goPrev();
    }
    modeRef.current = 'none';
    setIsInteracting(false);
    setDragDelta({ x: 0, y: 0 });
  }

  function touchDist(t1: ReactTouch, t2: ReactTouch) {
    return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
  }

  function onTouchStart(e: ReactTouchEvent<HTMLDivElement>) {
    setIsInteracting(true);
    if (e.touches.length === 2) {
      modeRef.current = 'pinch';
      pinchRef.current = {
        dist: Math.max(1, touchDist(e.touches[0], e.touches[1])),
        scale,
      };
      setDragDelta({ x: 0, y: 0 });
      return;
    }

    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 270) {
        toggleDoubleZoom();
        lastTapRef.current = 0;
        modeRef.current = 'none';
        return;
      }
      lastTapRef.current = now;
      const t = e.touches[0];
      startRef.current = { x: t.clientX, y: t.clientY, ox: offset.x, oy: offset.y };
      modeRef.current = scale > 1.02 ? 'pan' : 'swipe';
    }
  }

  function onTouchMove(e: ReactTouchEvent<HTMLDivElement>) {
    if (e.touches.length === 2 && pinchRef.current) {
      const dist = touchDist(e.touches[0], e.touches[1]);
      applyScale(pinchRef.current.scale * (dist / pinchRef.current.dist));
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      const dx = t.clientX - startRef.current.x;
      const dy = t.clientY - startRef.current.y;

      if (modeRef.current === 'pan' && scale > 1.02) {
        setOffset({ x: startRef.current.ox + dx, y: startRef.current.oy + dy });
      } else if (modeRef.current === 'swipe' || modeRef.current === 'dismiss') {
        if (modeRef.current === 'swipe' && Math.abs(dy) > 22 && Math.abs(dy) > Math.abs(dx) * 1.4 && dy > 0) {
          modeRef.current = 'dismiss';
        }
        if (modeRef.current === 'dismiss') {
          setDragDelta({ x: 0, y: Math.max(0, dy) });
        } else {
          const atEdge = (safeIndex === 0 && dx > 0) || (safeIndex === images.length - 1 && dx < 0);
          setDragDelta({ x: atEdge ? dx * 0.28 : dx, y: 0 });
        }
      }
    }
  }

  function onTouchEnd(e: ReactTouchEvent<HTMLDivElement>) {
    if (e.touches.length < 2) pinchRef.current = null;
    if (e.touches.length === 0) {
      if (modeRef.current === 'dismiss' && dragDelta.y > 90) {
        onClose();
      } else if (modeRef.current === 'swipe') {
        if (dragDelta.x < -50) goNext();
        else if (dragDelta.x > 50) goPrev();
      }
      modeRef.current = 'none';
      setIsInteracting(false);
      setDragDelta({ x: 0, y: 0 });
    }
  }

  if (typeof document === 'undefined') return null;
  const bgAlpha = dragDelta.y > 0 ? Math.max(0.2, 0.96 - dragDelta.y / 360) : 0.96;

  return createPortal(
    <AnimatePresence>
      {open && currentSrc && (
        <motion.div
          className="lightbox-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          style={{ background: `rgba(4, 6, 10, ${bgAlpha})` }}
          onClick={() => {
            if (scale <= 1.05) onClose();
          }}
        >
          <div className="lightbox-counter tabular-nums" onClick={(e) => e.stopPropagation()}>
            {safeIndex + 1}/{images.length}
          </div>

          {/* Botão Download (seta para baixo) ao lado das opções de ampliar no canto superior direito */}
          <div className="lightbox-controls" onClick={(e) => e.stopPropagation()}>
            {onDownload && (
              <button
                type="button"
                className="lightbox-btn download"
                onClick={() => onDownload(safeIndex)}
                aria-label="Baixar foto na memória do celular"
                title="Baixar foto no formato original"
              >
                <Download size={17} />
              </button>
            )}
            <button
              type="button"
              className="lightbox-btn"
              onClick={() => applyScale(scale - 0.5)}
              disabled={scale <= 1}
              aria-label="Diminuir zoom"
            >
              <ZoomOut size={18} />
            </button>
            <span className="lightbox-zoom-label tabular-nums">{Math.round(scale * 100)}%</span>
            <button
              type="button"
              className="lightbox-btn"
              onClick={() => applyScale(scale + 0.5)}
              disabled={scale >= 5}
              aria-label="Aumentar zoom"
            >
              <ZoomIn size={18} />
            </button>
            {scale > 1.02 && (
              <button type="button" className="lightbox-btn" onClick={resetZoom} aria-label="Resetar zoom">
                <RotateCcw size={16} />
              </button>
            )}
            <button type="button" className="lightbox-btn close" onClick={onClose} aria-label="Fechar">
              <X size={20} />
            </button>
          </div>

          {images.length > 1 && scale <= 1.02 && (
            <>
              <button
                type="button"
                className="lightbox-nav-arrow left"
                disabled={safeIndex === 0}
                onClick={(e) => {
                  e.stopPropagation();
                  goPrev();
                }}
                aria-label="Anterior"
              >
                <ChevronLeft size={22} />
              </button>
              <button
                type="button"
                className="lightbox-nav-arrow right"
                disabled={safeIndex === images.length - 1}
                onClick={(e) => {
                  e.stopPropagation();
                  goNext();
                }}
                aria-label="Próxima"
              >
                <ChevronRight size={22} />
              </button>
            </>
          )}

          <div
            className="lightbox-stage"
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={toggleDoubleZoom}
            onWheel={onWheel}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            style={{ cursor: scale > 1.02 ? 'grab' : 'zoom-in' }}
          >
            <div
              className="lightbox-zoom-wrap"
              style={{
                transform: `translate3d(${offset.x + dragDelta.x}px, ${offset.y + dragDelta.y}px, 0) scale(${scale})`,
                transition: isInteracting ? 'none' : 'transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <img
                key={currentSrc}
                src={currentSrc}
                alt={`Foto ${safeIndex + 1} de ${images.length}`}
                className="lightbox-image"
                draggable={false}
              />
            </div>
          </div>

          <div className="lightbox-bottom" onClick={(e) => e.stopPropagation()}>
            {images.length > 1 && (
              <div className="lightbox-dots">
                {images.map((_, i) => (
                  <button
                    type="button"
                    key={i}
                    className={`lightbox-dot ${i === safeIndex ? 'active' : ''}`}
                    onClick={() => setIndex(i)}
                    aria-label={`Foto ${i + 1}`}
                  />
                ))}
              </div>
            )}
            <div className="lightbox-hint">
              Pinça ou +/− para zoom · Seta ↓ para baixar original · Arraste para o lado
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
