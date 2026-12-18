'use client';
import 'maplibre-gl/dist/maplibre-gl.css';
import L from 'leaflet';
import '@maplibre/maplibre-gl-leaflet';
import type { Map as MlMap } from 'maplibre-gl';
import { useEffect, useState } from 'react';
import { TileLayer, useMap } from 'react-leaflet';

/** Style vectoriel moderne (OpenFreeMap, données OpenStreetMap, sans clé ni quota). Remplaçable par MapTiler, Stadia… */
const STYLE_URL = process.env.NEXT_PUBLIC_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';
/** Tuiles raster explicites (prioritaires si définies) ou de secours sans WebGL. */
const RASTER_URL = process.env.NEXT_PUBLIC_MAP_TILES_URL || undefined;
const ATTRIBUTION = process.env.NEXT_PUBLIC_MAP_ATTRIBUTION
  || '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

function webglSupported() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Libellés en français quand ils existent (Maroc, Algérie, Tunisie…), sinon nom latin, sinon nom local. */
function frenchLabels(m: MlMap) {
  for (const layer of m.getStyle().layers ?? []) {
    if (layer.type !== 'symbol' || !m.getLayoutProperty(layer.id, 'text-field')) continue;
    if (!/name/.test(JSON.stringify(m.getLayoutProperty(layer.id, 'text-field')))) continue;
    m.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']]);
  }
}

function VectorLayer() {
  const map = useMap();
  useEffect(() => {
    const gl = (L as unknown as { maplibreGL: (o: object) => L.Layer & { getMaplibreMap: () => MlMap } }).maplibreGL({ style: STYLE_URL, attribution: ATTRIBUTION });
    gl.addTo(map);
    const m = gl.getMaplibreMap();
    const onLoad = () => frenchLabels(m);
    m.on('style.load', onLoad);
    return () => {
      m.off('style.load', onLoad);
      map.removeLayer(gl);
    };
  }, [map]);
  return null;
}

/** Fond de carte : vectoriel (net, moderne) si WebGL est disponible, sinon tuiles raster. */
export function BaseMap() {
  const [vector, setVector] = useState<boolean | null>(null);
  useEffect(() => setVector(!RASTER_URL && webglSupported()), []);
  if (vector === null) return null;
  return vector
    ? <VectorLayer />
    : <TileLayer url={RASTER_URL ?? 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'} attribution={RASTER_URL ? ATTRIBUTION : '© <a href="https://carto.com/attributions">CARTO</a> © OpenStreetMap'} maxZoom={19} />;
}
