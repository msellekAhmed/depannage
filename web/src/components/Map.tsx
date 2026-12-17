'use client';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect } from 'react';
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';

const pin = (color: string, emoji: string) =>
  L.divIcon({
    className: '',
    html: `<div style="background:${color};width:36px;height:36px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.35);border:2px solid white"><span style="transform:rotate(45deg);font-size:16px">${emoji}</span></div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
  });
export const ICONS = { car: pin('#ef4444', '🚗'), truck: pin('#1f45d1', '🛻'), dest: pin('#10b981', '🏁'), pin: pin('#f59e0b', '📍') };

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  icon?: keyof typeof ICONS;
  label?: string;
  onClick?: () => void;
}

function Recenter({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, map.getZoom(), { animate: true });
  }, [center[0], center[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function ClickToMove({ onMove }: { onMove: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onMove(e.latlng.lat, e.latlng.lng) });
  return null;
}

/**
 * Carte (Leaflet). Fournisseur de tuiles configurable (OSM par défaut, Mapbox/Google via NEXT_PUBLIC_MAP_TILES_URL).
 * `draggable` : l'utilisateur corrige manuellement sa position (REG-042).
 */
export default function Map({
  center, zoom = 15, markers = [], draggable, onMove, line, radiusKm, className = 'h-72',
}: {
  center: [number, number];
  zoom?: number;
  markers?: MapMarker[];
  draggable?: boolean;
  onMove?: (lat: number, lng: number) => void;
  line?: Array<[number, number]>;
  radiusKm?: number;
  className?: string;
}) {
  return (
    <MapContainer center={center} zoom={zoom} className={`${className} w-full rounded-2xl`} scrollWheelZoom>
      <TileLayer url={process.env.NEXT_PUBLIC_MAP_TILES_URL ?? 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'} attribution={process.env.NEXT_PUBLIC_MAP_ATTRIBUTION ?? '© OpenStreetMap'} />
      <Recenter center={center} />
      {draggable && onMove && (
        <>
          <ClickToMove onMove={onMove} />
          <Marker position={center} icon={ICONS.car} draggable eventHandlers={{ dragend: (e) => { const p = (e.target as L.Marker).getLatLng(); onMove(p.lat, p.lng); } }} />
        </>
      )}
      {markers.map((m) => (
        <Marker key={m.id} position={[m.lat, m.lng]} icon={ICONS[m.icon ?? 'pin']} eventHandlers={m.onClick ? { click: m.onClick } : undefined}>
          {m.label && <Popup>{m.label}</Popup>}
        </Marker>
      ))}
      {line && line.length > 1 && <Polyline positions={line} pathOptions={{ color: '#1f45d1', dashArray: '6 8' }} />}
      {radiusKm && <Circle center={center} radius={radiusKm * 1000} pathOptions={{ color: '#2f5bea', fillOpacity: 0.06 }} />}
    </MapContainer>
  );
}
