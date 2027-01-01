'use client';
import { eur } from '@/lib/format';
import { t, useLang } from '@/lib/i18n';

export interface Estimate { currency?: string;
  minCents: number;
  maxCents: number;
  recommendedCents: number;
  regulated: boolean;
  priceType?: string;
  note?: string;
  paymentMethod?: 'CASH';
  platformFeesCents?: number;
}

/** Fourchette indicative présentée au client : le prix ferme est annoncé par le dépanneur, réglé en espèces sur place. */
export function EstimateCard({ estimate, compact }: { estimate: Estimate; compact?: boolean }) {
  useLang();
  const span = Math.max(1, estimate.maxCents - estimate.minCents);
  const pos = Math.min(100, Math.max(0, ((estimate.recommendedCents - estimate.minCents) / span) * 100));
  return (
    <div className="space-y-4">
      <div className="ticket relative overflow-hidden rounded-3xl border border-brand-100 bg-gradient-to-br from-brand-50 to-white p-6 text-brand-900" style={{ ['--notch' as string]: '#ffffff' }}>
        <div className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-600">{estimate.regulated ? t('Tarif réglementé') : t('Estimation indicative')}</div>
        <div className="mt-2 font-display text-4xl font-bold tabular-nums">
          {estimate.regulated ? eur(estimate.minCents, estimate.currency) : <>{eur(estimate.minCents, estimate.currency)} <span className="text-brand-200">–</span> {eur(estimate.maxCents, estimate.currency)}</>}
        </div>
        {!estimate.regulated && (
          <div className="mt-5">
            <div className="relative h-2 rounded-full bg-brand-100">
              <div className="absolute inset-y-0 start-0 rounded-full bg-gradient-to-r from-accent-400 to-accent-500" style={{ width: '100%' }} />
              <div className="absolute -top-1.5 h-5 w-5 -translate-x-1/2 rounded-full border-4 border-white bg-brand-500 shadow" style={{ left: `${pos}%` }} />
            </div>
            <div className="mt-2 flex justify-between text-xs text-slate-500"><span>{t('bas de fourchette')}</span><span>{t('prix habituel ≈ {v}', { v: eur(estimate.recommendedCents, estimate.currency) })}</span><span>{t('haut')}</span></div>
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-2 text-xs font-semibold">
          <span className="rounded-full bg-white px-3 py-1 text-brand-700 ring-1 ring-brand-100">{t('💶 Espèces, sur place')}</span>
          <span className="rounded-full bg-white px-3 py-1 text-brand-700 ring-1 ring-brand-100">{t('0 € de frais de service')}</span>
          <span className="rounded-full bg-white px-3 py-1 text-brand-700 ring-1 ring-brand-100">{t('Annulation gratuite')}</span>
        </div>
      </div>
      {!compact && (
        <ol className="grid gap-3 text-sm sm:grid-cols-3">
          <li className="rounded-2xl border border-sand-200 bg-white p-4"><div className="font-display text-lg font-bold text-accent-600">1</div>{t('Un dépanneur accepte et')}{' '}<strong>{t('vous annonce son prix ferme')}</strong>{' '}{t('avant de partir.')}</li>
          <li className="rounded-2xl border border-sand-200 bg-white p-4"><div className="font-display text-lg font-bold text-accent-600">2</div>{t('Tout supplément sur place (pièce, panne différente)')}{' '}<strong>{t('nécessite votre accord')}</strong>.</li>
          <li className="rounded-2xl border border-sand-200 bg-white p-4"><div className="font-display text-lg font-bold text-accent-600">3</div>{t('Vous réglez')}{' '}<strong>{t('directement le dépanneur en espèces')}</strong>{' '}{t('à la fin de l’intervention.')}</li>
        </ol>
      )}
      {estimate.note && !compact && <p className="text-xs text-slate-500">{estimate.note}</p>}
    </div>
  );
}
