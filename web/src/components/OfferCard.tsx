'use client';
import { useEffect, useState } from 'react';
import { eur, km, minutes } from '@/lib/format';
import { CATEGORY_ICONS, LOCATION_TYPES, MOTORISATIONS, VEHICLE_TYPES } from '@/lib/labels';
import { Badge, Button, Card } from './ui';
import { t, useLang, tServer } from '@/lib/i18n';

export interface Offer { currency?: string;
  offerId: string; requestId: string; reference: string; expiresAt: string; service: { name: string; code: string }; category: string;
  approxLocation: { lat: number; lng: number; city?: string; postalCode?: string }; locationType: string; vehicleAccessible: boolean; dangerReported: boolean;
  distanceMeters: number; etaSeconds: number; vehicle: { type: string; brand: string; model: string; motorisation: string };
  description?: string; destination: null | { address: string; distanceMeters?: number };
  recommendedPriceCents: number | null; estimate: null | { minCents: number; maxCents: number }; maxAllowedCents: number | null; regulated: boolean; paymentMethod: 'CASH';
}

const toCents = (v: string) => Math.round(parseFloat(v.replace(',', '.')) * 100);

/** Proposition de mission avec compte à rebours (DEP-005) : prix recommandé, le pro annonce librement son prix. */
export function OfferCard({ offer, onAccept, onReject, busy }: { offer: Offer; onAccept: (priceCents: number) => void; onReject: () => void; busy?: boolean }) {
  useLang();
  const [left, setLeft] = useState(0);
  const [price, setPrice] = useState(offer.recommendedPriceCents != null ? (offer.recommendedPriceCents / 100).toFixed(0) : '');
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.round((new Date(offer.expiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [offer.expiresAt]);
  const cents = toCents(price);
  const invalid = !Number.isFinite(cents) || cents < 100 || (offer.maxAllowedCents != null && cents > offer.maxAllowedCents);
  return (
    <Card className="space-y-4 border-accent-300 ring-4 ring-accent-100">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xs text-slate-500">{t('Nouvelle mission · {reference}', { reference: offer.reference })}</div>
          <div className="font-display text-lg font-bold">{CATEGORY_ICONS[offer.category]} {tServer(offer.service.name)}</div>
        </div>
        <div className={`rounded-full px-3 py-1 font-display text-lg font-bold tabular-nums ${left <= 10 ? 'bg-red-100 text-red-700' : 'bg-brand-50 text-brand-700'}`}>{left}s</div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div>📍 {offer.approxLocation.city ?? t('Secteur')} {offer.approxLocation.postalCode} <span className="text-slate-500">{t('(approx.)')}</span></div>
        <div>🛣️ {km(offer.distanceMeters)} · {minutes(offer.etaSeconds)}</div>
        <div>🚗 {offer.vehicle.brand} {offer.vehicle.model} · {VEHICLE_TYPES[offer.vehicle.type]} · {MOTORISATIONS[offer.vehicle.motorisation]}</div>
        <div>🅿️ {LOCATION_TYPES[offer.locationType]}{!offer.vehicleAccessible && t(' · accès difficile')}</div>
        {offer.destination && <div className="col-span-2">{t('🏁 Remorquage vers {address} ({v})', { address: offer.destination.address, v: km(offer.destination.distanceMeters) })}</div>}
      </div>
      {offer.description && <p className="rounded-xl bg-sand-50 p-2 text-sm">{offer.description}</p>}
      {offer.dangerReported && <Badge tone="red">{t('Situation dangereuse signalée')}</Badge>}
      <div className="rounded-2xl bg-sand-50 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="text-sm">
            <div className="text-xs font-semibold uppercase tracking-[0.15em] text-accent-600">{offer.regulated ? t('Tarif réglementé') : t('Prix recommandé')}</div>
            <div className="font-display text-2xl font-bold text-brand-900">{eur(offer.recommendedPriceCents, offer.currency)}</div>
            {offer.estimate && !offer.regulated && <div className="text-xs text-slate-500">{t('Estimation affichée au client : {v} – {v2}', { v: eur(offer.estimate.minCents, offer.currency), v2: eur(offer.estimate.maxCents, offer.currency) })}</div>}
          </div>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold text-slate-600">{t('Votre prix TTC (€)')}</span>
            <input
              inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} aria-label={t('Votre prix TTC en euros')}
              className="w-32 rounded-xl border border-sand-300 bg-white px-3 py-2 text-right font-display text-lg font-bold focus:border-brand-600 focus:outline-none"
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-slate-600">
          {t('Payé en espèces par le client à la fin de l’intervention · 0 % de commission.')}
          {offer.maxAllowedCents != null && <>{' '}{t('Maximum autorisé :')}{' '}<strong>{eur(offer.maxAllowedCents, offer.currency)}</strong>.</>}
        </p>
      </div>
      <div className="flex gap-2">
        <Button className="flex-1" size="lg" onClick={() => onAccept(cents)} busy={busy} disabled={left === 0 || invalid}>{t('Accepter à {v}', { v: Number.isFinite(cents) ? eur(cents, offer.currency) : '—' })}</Button>
        <Button variant="secondary" size="lg" onClick={onReject} disabled={busy || left === 0}>{t('Refuser')}</Button>
      </div>
    </Card>
  );
}
