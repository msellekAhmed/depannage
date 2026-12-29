'use client';
import { useEffect, useState } from 'react';
import { useCountry } from '@/lib/country';
import { NOTICE, noticeLang } from '@/lib/country-notice';

/** Avertissement (dans la langue de l'utilisateur) quand le pays choisi n'est pas encore ouvert. */
export function CountryNotice() {
  const { code, country } = useCountry();
  const [langs, setLangs] = useState<readonly string[]>([]);
  useEffect(() => setLangs(navigator.languages?.length ? navigator.languages : [navigator.language]), []);
  if (!country || country.launched !== false) return null;
  const lang = noticeLang(langs, code);
  const t = NOTICE[lang];
  return (
    <div role="status" data-testid="country-notice" lang={lang} dir={t.rtl ? 'rtl' : 'ltr'} className="rounded-xl border-s-4 border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <strong className="block">🌍 {t.title}</strong>
      <span className="mt-1 block leading-relaxed">{t.body}</span>
    </div>
  );
}
