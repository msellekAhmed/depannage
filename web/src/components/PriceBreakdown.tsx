'use client';
import { eur } from '@/lib/format';
import { t, useLang, tServer } from '@/lib/i18n';

interface QuoteItem { label: string; totalHtCents: number; vatRateBps?: number; quantity?: number }

/** Détail d'un prix convenu (lignes TTC). Réglé en espèces au dépanneur, sans frais de service. */
export function PriceBreakdown({ quote, currency }: { quote: { items: QuoteItem[]; subtotalHtCents: number; vatCents: number; totalTtcCents: number }; /** Devise de la demande (EUR, MAD…) */ currency?: string }) {
  useLang();
  const ttc = (i: QuoteItem) => i.totalHtCents + Math.round((i.totalHtCents * (i.vatRateBps ?? 2000)) / 10_000);
  return (
    <table className="w-full text-sm">
      <tbody>
        {quote.items.map((i, k) => (
          <tr key={k} className="border-b border-dashed border-sand-200"><td className="py-2">{tServer(i.label)}{i.quantity && i.quantity !== 1 ? ` × ${i.quantity}` : ''}</td><td className="py-2 text-right tabular-nums">{eur(ttc(i), currency)}</td></tr>
        ))}
        <tr className="text-xs text-slate-500"><td className="pt-3">{t('dont TVA')}</td><td className="pt-3 text-right tabular-nums">{eur(quote.vatCents, currency)}</td></tr>
        <tr className="text-lg font-bold"><td className="pt-1">{t('Total TTC')}</td><td className="pt-1 text-right tabular-nums">{eur(quote.totalTtcCents, currency)}</td></tr>
      </tbody>
    </table>
  );
}
