'use client';
import dynamic from 'next/dynamic';

/** Leaflet accède à `window` : rendu côté client uniquement. */
export const DynamicMap = dynamic(() => import('./Map'), { ssr: false, loading: () => <div className="h-72 w-full animate-pulse rounded-2xl bg-slate-200" /> });
