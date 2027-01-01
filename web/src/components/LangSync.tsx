'use client';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { getCountry } from '@/lib/country';
import { langForCountry, setLang } from '@/lib/i18n';

/** Langue du site selon le pays choisi : arabe au Maroc, en Algérie et en Tunisie, français pour les pays
 *  francophones, anglais ailleurs.
 *  Le back-office (/admin) reste en français. */
export function LangSync() {
  const path = usePathname();
  useEffect(() => {
    const sync = () => setLang(path?.startsWith('/admin') ? 'fr' : langForCountry(getCountry()));
    sync();
    window.addEventListener('dep-country', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('dep-country', sync);
      window.removeEventListener('storage', sync);
    };
  }, [path]);
  return null;
}
