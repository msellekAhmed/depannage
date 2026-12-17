'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Input } from './ui';

export interface Place { label: string; lat: number; lng: number; city?: string; postalCode?: string }

/** Recherche d'adresse (géocodage via l'API). */
export function AddressSearch({ onPick, placeholder = 'Rechercher une adresse…' }: { onPick: (p: Place) => void; placeholder?: string }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  useEffect(() => {
    if (q.trim().length < 4) return setResults([]);
    const t = setTimeout(() => {
      api<Place[]>(`/geo/search?q=${encodeURIComponent(q)}`).then(setResults).catch(() => setResults([]));
    }, 400);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="relative">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {results.length > 0 && (
        <ul className="absolute z-[1000] mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          {results.map((r, i) => (
            <li key={i}>
              <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-brand-50" onClick={() => { onPick(r); setQ(r.label); setResults([]); }}>
                {r.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
