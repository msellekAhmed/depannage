'use client';
import clsx from 'clsx';
import { DynamicMap } from './DynamicMap';
import { Badge, Empty } from './ui';
import { eur, km, minutes } from '@/lib/format';
import { t, useLang } from '@/lib/i18n';

export interface MapProvider {
  id: string;
  name: string;
  company: string | null;
  ratingAvg: number;
  ratingCount: number;
  missionsCompleted: number;
  vehicleType: string | null;
  status: 'AVAILABLE' | 'BUSY' | 'UNSUITABLE' | 'OFFLINE';
  unsuitableReason?: 'VEHICLE' | 'DOCUMENTS' | null;
  selectable: boolean;
  alreadyContacted: boolean;
  position: { lat: number; lng: number; source: 'LIVE' | 'AREA' };
  area: { name: string; centerLat: number; centerLng: number; radiusKm: number };
  /** AREA : zone d'intervention ; LIVE : à portée de sa position en direct */
  coverage?: 'AREA' | 'LIVE';
  distanceMeters: number | null;
  etaSeconds: number | null;
  approxPriceCents: number | null;
  /** Fourchette de prix propre à ce dépanneur */
  approxMinCents?: number | null;
  approxMaxCents?: number | null;
  priceBasis: 'REGULATED' | 'REFERENCE' | 'HISTORY' | null;
}

const STATUS_UI: Record<MapProvider['status'], { label: string; tone: 'green' | 'amber' | 'gray'; color: string }> = {
  AVAILABLE: { label: 'Disponible', tone: 'green', color: '#10b981' },
  BUSY: { label: 'En mission', tone: 'amber', color: '#f59e0b' },
  UNSUITABLE: { label: 'Non disponible pour ce service', tone: 'gray', color: '#94a3b8' },
  OFFLINE: { label: 'Hors ligne', tone: 'gray', color: '#a8a29e' },
};
const UNSUITABLE_WHY: Record<string, string> = { VEHICLE: 'en ligne, mais son véhicule n’est pas équipé pour ce service', DOCUMENTS: 'en ligne, mais pas encore habilité pour ce service' };
/** Fourchette de prix d'un dépanneur (« 85 – 100 € »), prix unique si tarif réglementé. */
export function priceRange(p: Pick<MapProvider, 'approxPriceCents' | 'approxMinCents' | 'approxMaxCents'>, currency?: string) {
  const min = p.approxMinCents ?? p.approxPriceCents;
  const max = p.approxMaxCents ?? p.approxPriceCents;
  if (min == null || max == null) return '';
  return min === max ? eur(min, currency) : `${eur(min, currency)} – ${eur(max, currency)}`;
}

const BASIS: Record<string, string> = { REGULATED: 'tarif réglementé', REFERENCE: 'prix de référence', HISTORY: 'selon ses tarifs habituels' };

/**
 * Carte + liste des dépanneurs dont la zone couvre le lieu de la panne. Le client voit qui est disponible,
 * à quelle distance, et un prix approximatif ; il choisit lui-même son dépanneur.
 */
export function ProviderPicker({ center, providers, selectedId, onSelect, currency }: {
  center: [number, number];
  currency?: string;
  providers: MapProvider[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  useLang();
  const selected = providers.find((p) => p.id === selectedId) ?? null;
  const shown = providers.slice(0, 25);
  const fit: Array<[number, number]> = [center, ...shown.filter((p) => p.status === 'AVAILABLE').slice(0, 8).map((p) => [p.position.lat, p.position.lng] as [number, number])];
  if (!providers.length) {
    return <Empty>{t('Aucun dépanneur ne couvre encore ce secteur pour cette prestation. Essayez une autre prestation ou contactez l’assistance.')}</Empty>;
  }
  return (
    <div className="space-y-4">
      <div className="relative">
        <DynamicMap
          center={center}
          zoom={12}
          className="h-80"
          fit={fit.length > 1 ? fit : undefined}
          markers={[
            { id: 'me', lat: center[0], lng: center[1], icon: 'car', label: t('Votre véhicule') },
            ...shown.map((p) => ({
              id: p.id, lat: p.position.lat, lng: p.position.lng,
              custom: { color: p.alreadyContacted ? '#a8a29e' : STATUS_UI[p.status].color, emoji: '🛻', size: p.id === selectedId ? 46 : 34, ring: p.id === selectedId ? '#ff5a36' : 'white' },
              label: `${p.name} — ${p.alreadyContacted ? t('déjà sollicité') : t(STATUS_UI[p.status].label)}${p.approxPriceCents != null ? ` · ${priceRange(p, currency)}` : ''}`,
              onClick: p.selectable ? () => onSelect(p.id) : undefined,
            })),
          ]}
          circles={selected ? [{ lat: selected.area.centerLat, lng: selected.area.centerLng, radiusKm: selected.area.radiusKm, color: '#ff5a36' }] : []}
        />
        <div className="pointer-events-none absolute bottom-3 left-3 z-[500] flex flex-wrap gap-2 rounded-xl bg-white/90 px-3 py-2 text-[11px] font-semibold text-slate-600 shadow">
          {Object.values(STATUS_UI).map((s) => <span key={s.label} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{t(s.label)}</span>)}
        </div>
      </div>

      <ul className="grid gap-2" aria-label={t('Dépanneurs')}>
        {shown.map((p) => {
          const ui = { ...STATUS_UI[p.status], label: t(STATUS_UI[p.status].label) };
          const active = p.id === selectedId;
          return (
            <li key={p.id}>
              <button
                type="button"
                disabled={!p.selectable}
                onClick={() => onSelect(p.id)}
                aria-pressed={active}
                className={clsx(
                  'flex w-full items-center gap-3 rounded-2xl border-2 p-3 text-left transition',
                  active ? 'border-accent-400 bg-accent-50' : 'border-sand-200 bg-white hover:border-brand-200',
                  !p.selectable && 'cursor-not-allowed opacity-60',
                )}
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg" style={{ background: `${ui.color}22` }}>🛻</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{p.name}</span>
                    {p.company && <span className="text-xs text-slate-500">{p.company}</span>}
                    <Badge tone={p.alreadyContacted ? 'gray' : ui.tone}>{p.alreadyContacted ? t('Déjà sollicité') : ui.label}</Badge>
                    {p.coverage === 'LIVE' && <span className="text-xs text-brand-700" title={t('Ce dépanneur est à proximité, d’après sa position en direct')}>{t('📡 à proximité')}</span>}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {p.ratingCount ? t('★ {v} ({v2} avis)', { v: p.ratingAvg.toFixed(1), v2: p.ratingCount }) : t('Nouveau')} · {p.status === 'AVAILABLE' && p.etaSeconds != null ? t('{v} · arrivée ~{v2}', { v: km(p.distanceMeters), v2: minutes(p.etaSeconds) }) : p.status === 'UNSUITABLE' ? UNSUITABLE_WHY[p.unsuitableReason ?? 'VEHICLE'] : t('zone : {v}', { v: p.area.name })}
                  </span>
                </span>
                {p.approxPriceCents != null && (
                  <span className="text-right">
                    <span className="block whitespace-nowrap font-display text-lg font-bold tabular-nums text-brand-800" data-testid="provider-price">{priceRange(p, currency)}</span>
                    <span className="block text-[11px] text-slate-500">{p.priceBasis ? t(BASIS[p.priceBasis] ?? '') : ''}</span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
