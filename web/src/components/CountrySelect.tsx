'use client';
import clsx from 'clsx';
import { flag, useCountry } from '@/lib/country';
import { t, useLang, tServer } from '@/lib/i18n';

/** Choix du pays (adresses, indicatif téléphonique, devise). */
export function CountrySelect({ className, compact, wide }: { className?: string; compact?: boolean; /** Pleine largeur (formulaires) */ wide?: boolean }) {
  useLang();
  const { code, countries, setCountry } = useCountry();
  return (
    <label className={clsx('relative inline-flex items-center', wide && 'w-full', className)}>
      <span className="sr-only">{t('Pays')}</span>
      <select
        value={code}
        onChange={(e) => setCountry(e.target.value)}
        className={clsx('cursor-pointer appearance-none border border-sand-300 bg-white pl-3 pr-7 text-sm font-medium text-slate-700 hover:bg-sand-100 focus:outline-none focus:ring-2 focus:ring-brand-300', wide ? 'w-full rounded-xl py-2.5' : 'rounded-full py-1.5')}
        aria-label={t('Pays')}
      >
        {(countries.length ? countries : [{ code, name: code }]).map((c) => (
          <option key={c.code} value={c.code}>{flag(c.code)} {compact ? c.code : tServer(c.name)}</option>
        ))}
      </select>
      <span className="pointer-events-none absolute right-2.5 text-xs text-slate-500">▾</span>
    </label>
  );
}
