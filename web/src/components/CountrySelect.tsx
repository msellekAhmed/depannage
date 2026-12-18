'use client';
import clsx from 'clsx';
import { flag, useCountry } from '@/lib/country';

/** Choix du pays (adresses, indicatif téléphonique, devise). */
export function CountrySelect({ className, compact }: { className?: string; compact?: boolean }) {
  const { code, countries, setCountry } = useCountry();
  return (
    <label className={clsx('relative inline-flex items-center', className)}>
      <span className="sr-only">Pays</span>
      <select
        value={code}
        onChange={(e) => setCountry(e.target.value)}
        className="cursor-pointer appearance-none rounded-full border border-sand-300 bg-white py-1.5 pl-3 pr-7 text-sm font-medium text-slate-700 hover:bg-sand-100 focus:outline-none focus:ring-2 focus:ring-brand-300"
        aria-label="Pays"
      >
        {(countries.length ? countries : [{ code, name: code }]).map((c) => (
          <option key={c.code} value={c.code}>{flag(c.code)} {compact ? c.code : c.name}</option>
        ))}
      </select>
      <span className="pointer-events-none absolute right-2.5 text-xs text-slate-500">▾</span>
    </label>
  );
}
