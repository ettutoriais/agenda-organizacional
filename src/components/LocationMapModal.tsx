import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Check, Crosshair, ExternalLink, Layers, MapPin, Search, Trash2, X } from 'lucide-react';
import { LocationCoords, buildGoogleMapsUrl } from '../types';
import { useBackHandler } from '../backStack';

type LocationMapModalProps = {
  open: boolean;
  initialCoords?: LocationCoords;
  initialText?: string;
  onClose: () => void;
  onConfirm: (coords: LocationCoords | undefined, suggestedAddress?: string) => void;
};

// Pin vermelho nítido estilo Google Maps em SVG inline (não depende de imagens externas)
const RED_PIN_ICON = L.divIcon({
  className: 'smart-red-pin-wrapper',
  html: `<svg width="34" height="44" viewBox="0 0 34 44" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 5px 8px rgba(0,0,0,0.45));">
    <path d="M17 1C8.163 1 1 8.163 1 17C1 28.25 17 43 17 43C17 43 33 28.25 33 17C33 8.163 25.837 1 17 1Z" fill="#EA4335" stroke="#FFFFFF" stroke-width="2"/>
    <circle cx="17" cy="16.5" r="6" fill="#FFFFFF"/>
    <circle cx="17" cy="16.5" r="2.6" fill="#B31412"/>
  </svg>`,
  iconSize: [34, 44],
  iconAnchor: [17, 43],
});

const DEFAULT_BRAZIL_CENTER: LocationCoords = { lat: -15.793889, lng: -47.882778 };

export function LocationMapModal({
  open,
  initialCoords,
  initialText = '',
  onClose,
  onConfirm,
}: LocationMapModalProps) {
  const [coords, setCoords] = useState<LocationCoords | undefined>(initialCoords);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [resolvedLabel, setResolvedLabel] = useState(initialText);
  const [mapMode, setMapMode] = useState<'street' | 'satellite'>('street');
  const [statusMsg, setStatusMsg] = useState('');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  useBackHandler(open, onClose);

  useEffect(() => {
    if (open) {
      setCoords(initialCoords);
      setResolvedLabel(initialText || '');
      setSearchQuery('');
      setStatusMsg('');
    }
  }, [open, initialCoords, initialText]);

  function placePin(target: LocationCoords, zoomTo = false) {
    setCoords(target);
    const map = mapRef.current;
    if (!map) return;
    if (markerRef.current) {
      markerRef.current.setLatLng([target.lat, target.lng]);
    } else {
      const m = L.marker([target.lat, target.lng], { icon: RED_PIN_ICON, draggable: true }).addTo(map);
      m.on('dragend', () => {
        const ll = m.getLatLng();
        const next = { lat: ll.lat, lng: ll.lng };
        setCoords(next);
        void reverseGeocode(next);
      });
      markerRef.current = m;
    }
    if (zoomTo) {
      map.setView([target.lat, target.lng], Math.max(map.getZoom(), 16), { animate: true });
    }
  }

  async function reverseGeocode(point: LocationCoords) {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${point.lat}&lon=${point.lng}&accept-language=pt-BR`
      );
      if (!res.ok) return;
      const data = (await res.json()) as { display_name?: string };
      if (data.display_name) {
        setResolvedLabel(data.display_name);
      }
    } catch {
      // offline ou indisponível: mantém coordenadas
    }
  }

  // Inicializa o mapa Leaflet ao abrir o pop-up
  useEffect(() => {
    if (!open) return;

    const timer = window.setTimeout(() => {
      const container = mapContainerRef.current;
      if (!container || mapRef.current) return;

      const center = initialCoords ?? DEFAULT_BRAZIL_CENTER;
      const zoom = initialCoords ? 16 : 4;

      const map = L.map(container, {
        center: [center.lat, center.lng],
        zoom,
        zoomControl: false,
        attributionControl: false,
      });

      const layer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map);

      mapRef.current = map;
      tileLayerRef.current = layer;

      if (initialCoords) {
        placePin(initialCoords, false);
      }

      map.on('click', (ev: L.LeafletMouseEvent) => {
        const clicked = { lat: ev.latlng.lat, lng: ev.latlng.lng };
        placePin(clicked, false);
        setStatusMsg('');
        void reverseGeocode(clicked);
      });

      window.setTimeout(() => {
        map.invalidateSize();
      }, 120);
    }, 80);

    return () => {
      window.clearTimeout(timer);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
        tileLayerRef.current = null;
      }
    };
  }, [open]);

  // Alterna entre Mapa de Ruas e Satélite
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const url =
      mapMode === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    tileLayerRef.current = L.tileLayer(url, { maxZoom: 19 }).addTo(map);
  }, [mapMode]);

  async function handleSearch() {
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    setStatusMsg('');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=pt-BR&q=${encodeURIComponent(q)}`
      );
      if (!res.ok) throw new Error('offline');
      const items = (await res.json()) as { lat: string; lon: string; display_name: string }[];
      if (items.length === 0) {
        setStatusMsg('Endereço não encontrado. Tente incluir cidade ou estado.');
      } else {
        const found = items[0];
        const pt = { lat: Number(found.lat), lng: Number(found.lon) };
        placePin(pt, true);
        setResolvedLabel(found.display_name);
      }
    } catch {
      setStatusMsg('Sem internet para buscar no mapa. Você ainda pode digitar o local manualmente.');
    } finally {
      setSearching(false);
    }
  }

  function locateMe() {
    if (!navigator.geolocation) {
      setStatusMsg('GPS indisponível neste dispositivo.');
      return;
    }
    setStatusMsg('Obtendo sua localização...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        placePin(pt, true);
        setStatusMsg('');
        void reverseGeocode(pt);
      },
      () => {
        setStatusMsg('Permita acesso à localização ou toque direto no mapa para marcar o pin.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="popup-backdrop z-top-max"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
        >
          <motion.div
            className="glass-popup map-picker-popup glass-panel"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="popup-header">
              <div>
                <span className="eyebrow">LOCALIZAÇÃO · PIN VERMELHO</span>
                <h3>Marcar local no mapa</h3>
              </div>
              <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar mapa">
                <X size={19} />
              </button>
            </header>

            <div className="map-search-bar">
              <div className="search-input-wrap" style={{ margin: 0, flex: 1 }}>
                <Search size={14} />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar rua, estádio, cidade..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSearch();
                  }}
                />
              </div>
              <button
                type="button"
                className="primary-button sm"
                disabled={searching}
                onClick={() => void handleSearch()}
              >
                {searching ? '...' : 'Ir'}
              </button>
            </div>

            <div className="map-stage-wrap">
              <div ref={mapContainerRef} className="leaflet-liquid-container" />
              <div className="map-floating-tools">
                <button
                  type="button"
                  className="map-tool-pill"
                  onClick={locateMe}
                  title="Usar minha localização"
                >
                  <Crosshair size={15} />
                </button>
                <button
                  type="button"
                  className="map-tool-pill"
                  onClick={() => setMapMode((m) => (m === 'street' ? 'satellite' : 'street'))}
                  title={mapMode === 'street' ? 'Ver Satélite' : 'Ver Mapa'}
                >
                  <Layers size={15} />
                </button>
              </div>
              <div className="map-hint-pill">
                <MapPin size={12} color="#EA4335" /> Toque no mapa ou arraste o pin vermelho
              </div>
            </div>

            {statusMsg && <div className="map-status-note">{statusMsg}</div>}

            {coords && (
              <div className="map-selected-box">
                <div className="map-selected-copy">
                  <strong className="tabular-nums">
                    Pin: {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                  </strong>
                  {resolvedLabel && <small>{resolvedLabel}</small>}
                </div>
                <a
                  href={buildGoogleMapsUrl(coords, resolvedLabel)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mini-glass-tool-btn"
                  title="Ver no Google Maps"
                >
                  <ExternalLink size={12} /> Maps
                </a>
                <button
                  type="button"
                  className="icon-button sm"
                  onClick={() => {
                    setCoords(undefined);
                    if (markerRef.current && mapRef.current) {
                      mapRef.current.removeLayer(markerRef.current);
                      markerRef.current = null;
                    }
                  }}
                  aria-label="Remover pin"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            )}

            <footer className="modal-footer sticky-footer">
              <button type="button" className="secondary-button" onClick={onClose}>
                Cancelar
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  onConfirm(coords, resolvedLabel);
                  onClose();
                }}
              >
                <Check size={15} /> Confirmar pin
              </button>
            </footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
