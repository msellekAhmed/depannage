'use client';
import { useEffect, useState } from 'react';
import { eur, km, minutes } from '@/lib/format';
import { CATEGORY_ICONS, LOCATION_TYPES, MOTORISATIONS, VEHICLE_TYPES } from '@/lib/labels';
import { Badge, Button, Card } from './ui';

export interface Offer {
  offerId: string; requestId: string; reference: string; expiresAt: string; service: { name: string; code: string }; category: string;
  approxLocation: { lat: number; lng: number; city?: string; postalCode?: string }; locationType: string; vehicleAccessible: boolean; dangerReported: boolean;
  distanceMeters: number; etaSeconds: number; vehicle: { type: string; brand: string; model: string; motorisation: string };
  description?: string; destination: null | { address: string; distanceMeters?: number }; estimatedTotalCents?: number | null; estimatedPayoutCents?: number | null;
}

/** Proposition de mission avec compte à rebours (DEP-005). */
export function OfferCard({ offer, onAccept, onReject, busy }: { offer: Offer; onAccept: () => void; onReject: () => void; busy?: boolean }) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.round((new Date(offer.expiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [offer.expiresAt]);
  return (
    <Card className="space-y-3 border-brand-300 ring-2 ring-brand-100">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xs text-slate-500">Nouvelle mission · {offer.reference}</div>
          <div className="text-lg font-bold">{CATEGORY_ICONS[offer.category]} {offer.service.name}</div>
        </div>
        <div className={`rounded-full px-3 py-1 text-lg font-black ${left <= 10 ? 'bg-red-100 text-red-700' : 'bg-brand-50 text-brand-700'}`}>{left}s</div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div>📍 {offer.approxLocation.city ?? 'Secteur'} {offer.approxLocation.postalCode} <span className="text-slate-500">(approx.)</span></div>
        <div>🛣️ {km(offer.distanceMeters)} · {minutes(offer.etaSeconds)}</div>
        <div>🚗 {offer.vehicle.brand} {offer.vehicle.model} · {VEHICLE_TYPES[offer.vehicle.type]} · {MOTORISATIONS[offer.vehicle.motorisation]}</div>
        <div>🅿️ {LOCATION_TYPES[offer.locationType]}{!offer.vehicleAccessible && ' · accès difficile'}</div>
        {offer.destination && <div className="col-span-2">🏁 Remorquage vers {offer.destination.address} ({km(offer.destination.distanceMeters)})</div>}
      </div>
      {offer.description && <p className="rounded-lg bg-slate-50 p-2 text-sm">{offer.description}</p>}
      {offer.dangerReported && <Badge tone="red">Situation dangereuse signalée</Badge>}
      {offer.estimatedTotalCents != null && <div className="text-sm">Montant client : <strong>{eur(offer.estimatedTotalCents)} TTC</strong>{offer.estimatedPayoutCents != null && <> · Votre versement estimé : <strong className="text-emerald-700">{eur(offer.estimatedPayoutCents)}</strong></>}</div>}
      <div className="flex gap-2">
        <Button className="flex-1" size="lg" onClick={onAccept} busy={busy} disabled={left === 0}>Accepter</Button>
        <Button variant="secondary" size="lg" onClick={onReject} disabled={busy || left === 0}>Refuser</Button>
      </div>
    </Card>
  );
}
