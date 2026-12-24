'use client';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect } from 'react';
import { Circle, MapContainer, Marker, Polyline, Popup, useMap, useMapEvents } from 'react-leaflet';
import { BaseMap } from './BaseMap';

export const pin = (color: string, emoji: string, size = 36, ring = 'white') =>
  L.divIcon({
    className: '',
    html: `<div style="background:${color};width:${size}px;height:${size}px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.25);border:3px solid ${ring}"><span style="transform:rotate(45deg);font-size:${Math.round(size * 0.45)}px">${emoji}</span></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
  });
export const ICONS = { car: pin('#ff5a36', '🚗'), truck: pin('#1f6f6a', '🛻'), dest: pin('#10b981', '🏁'), pin: pin('#f59e0b', '📍') };

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  icon?: keyof typeof ICONS;
  /** Repère sur mesure (prioritaire sur `icon`) : couleur, emoji, taille */
  custom?: { color: string; emoji: string; size?: number; ring?: string };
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

function FitBounds({ points }: { points: Array<[number, number]> }) {
  const map = useMap();
  const key = points.map((p) => p.join(',')).join('|');
  useEffect(() => {
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 14 });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function ClickToMove({ onMove }: { onMove: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onMove(e.latlng.lat, e.latlng.lng) });
  return null;
}

/**
 * Carte (Leaflet + fond vectoriel MapLibre). Style configurable (NEXT_PUBLIC_MAP_STYLE_URL) ou tuiles raster (NEXT_PUBLIC_MAP_TILES_URL).
 * `draggable` : l'utilisateur corrige manuellement sa position (REG-042).
 */
export default function Map({
  center, zoom = 15, markers = [], draggable, onMove, line, trail, radiusKm, circles = [], fit, className = 'h-72',
}: {
  center: [number, number];
  zoom?: number;
  markers?: MapMarker[];
  draggable?: boolean;
  onMove?: (lat: number, lng: number) => void;
  line?: Array<[number, number]>;
  /** Trajet parcouru (trait plein) */
  trail?: Array<[number, number]>;
  radiusKm?: number;
  /** Zones dessinées (ex. zone d'intervention d'un dépanneur) */
  circles?: Array<{ lat: number; lng: number; radiusKm: number; color?: string }>;
  /** Cadre la carte pour afficher tous ces points */
  fit?: Array<[number, number]>;
  className?: string;
}) {
  return (
    <MapContainer center={center} zoom={zoom} className={`${className} w-full rounded-2xl`} scrollWheelZoom>
      <BaseMap />
      {fit && fit.length > 1 ? <FitBounds points={fit} /> : <Recenter center={center} />}
      {draggable && onMove && (
        <>
          <ClickToMove onMove={onMove} />
          <Marker position={center} icon={ICONS.car} draggable eventHandlers={{ dragend: (e) => { const p = (e.target as L.Marker).getLatLng(); onMove(p.lat, p.lng); } }} />
        </>
      )}
      {markers.map((m) => (
        <Marker key={m.id} position={[m.lat, m.lng]} icon={m.custom ? pin(m.custom.color, m.custom.emoji, m.custom.size, m.custom.ring) : ICONS[m.icon ?? 'pin']} eventHandlers={m.onClick ? { click: m.onClick } : undefined}>
          {m.label && <Popup>{m.label}</Popup>}
        </Marker>
      ))}
      {trail && trail.length > 1 && <Polyline positions={trail} pathOptions={{ color: '#1f6f6a', weight: 4, opacity: 0.75 }} />}
      {line && line.length > 1 && <Polyline positions={line} pathOptions={{ color: '#1f6f6a', dashArray: '6 8' }} />}
      {radiusKm && <Circle center={center} radius={radiusKm * 1000} pathOptions={{ color: '#1f6f6a', fillOpacity: 0.06 }} />}
      {circles.map((c, i) => <Circle key={i} center={[c.lat, c.lng]} radius={c.radiusKm * 1000} pathOptions={{ color: c.color ?? '#1f6f6a', weight: 1.5, fillOpacity: 0.07, dashArray: '4 6' }} />)}
    </MapContainer>
  );
}
