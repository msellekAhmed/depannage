import { eur } from '@/lib/format';

interface QuoteItem { label: string; totalHtCents: number; quantity?: number }

export function PriceBreakdown({ quote }: { quote: { items: QuoteItem[]; subtotalHtCents: number; vatCents: number; totalTtcCents: number } }) {
  return (
    <table className="w-full text-sm">
      <tbody>
        {quote.items.map((i, k) => (
          <tr key={k} className="border-b border-slate-100"><td className="py-2">{i.label}</td><td className="py-2 text-right">{eur(i.totalHtCents)} HT</td></tr>
        ))}
        <tr><td className="pt-3 text-slate-500">Total HT</td><td className="pt-3 text-right">{eur(quote.subtotalHtCents)}</td></tr>
        <tr><td className="text-slate-500">TVA</td><td className="text-right">{eur(quote.vatCents)}</td></tr>
        <tr className="text-lg font-bold"><td className="pt-2">Total TTC</td><td className="pt-2 text-right">{eur(quote.totalTtcCents)}</td></tr>
      </tbody>
    </table>
  );
}

