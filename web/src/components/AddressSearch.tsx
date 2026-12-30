'use client';
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useCountry } from '@/lib/country';
import { Input } from './ui';
import { t, useLang, tServer } from '@/lib/i18n';

export interface Place { label: string; main?: string; secondary?: string; lat: number; lng: number; city?: string; postalCode?: string; countryCode?: string; kind?: string; radiusKm?: number }

const KIND_ICON: Record<string, string> = { address: '📍', street: '🛣️', city: '🏙️', postcode: '🏷️', poi: '⭐', region: '🗺️', department: '🗺️' };

/**
 * Recherche d'adresse avec autocomplétion : adresse, rue, ville, code postal, département ou région, dans le pays choisi.
 * `near` : priorise les résultats proches (position actuelle). Clavier : ↑ ↓ Entrée Échap.
 */
export function AddressSearch({ onPick, placeholder, near, precise }: {
  onPick: (p: Place) => void;
  placeholder?: string;
  near?: { lat: number; lng: number } | null;
  /** Lieu précis attendu (ex. destination de remorquage) : régions et départements exclus */
  precise?: boolean;
}) {
  useLang();
  const { code, country } = useCountry();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const picked = useRef<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2 || query === picked.current) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(() => {
      const bias = near ? `&lat=${near.lat.toFixed(3)}&lng=${near.lng.toFixed(3)}` : '';
      api<Place[]>(`/geo/search?q=${encodeURIComponent(query)}&country=${code}${bias}`)
        .then((r) => { if (!cancelled) { setResults(precise ? r.filter((x) => x.kind !== 'region' && x.kind !== 'department') : r); setActive(0); setOpen(true); } })
        .catch(() => { if (!cancelled) setResults([]); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 220);
    return () => { cancelled = true; clearTimeout(t); };
  }, [q, code, near?.lat, near?.lng, precise]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const pick = (r: Place) => {
    picked.current = r.label;
    setQ(r.label);
    setResults([]);
    setOpen(false);
    onPick(r);
  };

  const label = placeholder ?? t('Adresse, ville ou code postal{v}', { v: country ? ` (${tServer(country.name)})` : '' });
  const showEmpty = open && !loading && q.trim().length >= 2 && q.trim() !== picked.current && results.length === 0;
  return (
    <div className="relative" ref={box}>
      <Input
        value={q}
        onChange={(e) => { picked.current = null; setQ(e.target.value); }}
        onFocus={() => results.length && setOpen(true)}
        onKeyDown={(e) => {
          if (!open || !results.length) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % results.length); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + results.length) % results.length); }
          else if (e.key === 'Enter') { e.preventDefault(); pick(results[active]); }
          else if (e.key === 'Escape') setOpen(false);
        }}
        placeholder={label}
        aria-label={label}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-autocomplete="list"
        autoComplete="off"
      />
      {loading && <span className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" aria-hidden />}
      {open && results.length > 0 && (
        <ul role="listbox" className="absolute z-[1000] mt-1 max-h-80 w-full overflow-auto rounded-xl border border-sand-200 bg-white py-1 shadow-xl">
          {results.map((r, i) => (
            <li key={`${r.label}-${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(r)}
                className={clsx('flex w-full items-start gap-3 px-3 py-2 text-left', i === active ? 'bg-brand-50' : 'hover:bg-sand-100')}
              >
                <span className="mt-0.5 text-base" aria-hidden>{KIND_ICON[r.kind ?? 'address'] ?? '📍'}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-800">{r.main ?? r.label}</span>
                  {r.secondary && <span className="block truncate text-xs text-slate-500">{r.secondary}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {showEmpty && (
        <div className="absolute z-[1000] mt-1 w-full rounded-xl border border-sand-200 bg-white px-3 py-2 text-sm text-slate-500 shadow-xl">{t('Aucun résultat{v}. Vérifiez le pays choisi ou placez le repère sur la carte.', { v: country ? ` en ${tServer(country.name)}` : '' })}</div>
      )}
    </div>
  );
}
