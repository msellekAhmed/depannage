'use client';
import { t, useLang } from '@/lib/i18n';
/**
 * Petites illustrations des étapes « Comment ça marche » (SVG aux couleurs de l'application :
 * pétrole #0b2b2a, sarcelle #1f6f6a, corail #ff5a36, sable).
 */
const P = '#0b2b2a';
const T = '#1f6f6a';
const C = '#ff5a36';
const SAND = '#f5efe5';
const MINT = '#eef6f5';

function Truck({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  useLang();
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="0" y="8" width="34" height="14" rx="3" fill={P} />
      <path d="M22 8h9l7 8v6H22z" fill={P} />
      <path d="M25 10h5l4 5h-9z" fill="#fff" />
      <path d="M4 8 L14 -6" stroke={P} strokeWidth="3" strokeLinecap="round" />
      <path d="M14 -6 v6" stroke={P} strokeWidth="1.6" />
      <path d="M14 1 a2.5 2.5 0 1 0 2.5 2.5" stroke={P} strokeWidth="1.6" fill="none" />
      <rect x="25" y="4" width="5" height="3" rx="1" fill={C} />
      <circle cx="9" cy="23" r="4.2" fill={P} stroke="#fff" strokeWidth="2" />
      <circle cx="30" cy="23" r="4.2" fill={P} stroke="#fff" strokeWidth="2" />
    </g>
  );
}

function Pin({ x, y, color = C }: { x: number; y: number; color?: string }) {
  useLang();
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 0c-6.5-8-10-12.5-10-17a10 10 0 0 1 20 0c0 4.5-3.5 9-10 17z" fill={color} />
      <circle cx="0" cy="-17" r="3.8" fill="#fff" />
    </g>
  );
}

/** 1 — Signalez la panne depuis votre téléphone (position GPS). */
export function ArtReport() {
  useLang();
  return (
    <svg viewBox="0 0 200 130" className="h-full w-full" role="img" aria-label={t('Téléphone affichant votre position sur une carte')}>
      <rect x="0" y="0" width="200" height="130" rx="18" fill={MINT} />
      <circle cx="150" cy="40" r="28" fill="#d3e8e6" />
      <rect x="62" y="12" width="64" height="110" rx="12" fill={P} />
      <rect x="67" y="22" width="54" height="86" rx="6" fill={SAND} />
      <path d="M67 60 Q90 48 121 70" stroke="#dccbb2" strokeWidth="6" fill="none" />
      <path d="M85 22 L98 108" stroke="#eadfcf" strokeWidth="5" />
      <circle cx="94" cy="66" r="13" fill={C} opacity="0.18" />
      <Pin x={94} y={72} />
      <rect x="86" y="113" width="16" height="3" rx="1.5" fill="#3f8c86" />
      <g transform="translate(136 82)">
        <path d="M14 0 L28 24 H0 Z" fill={C} />
        <rect x="12.8" y="7" width="2.4" height="9" rx="1.2" fill="#fff" />
        <circle cx="14" cy="19.5" r="1.5" fill="#fff" />
      </g>
      <g transform="translate(18 88)">
        <rect x="0" y="10" width="36" height="12" rx="5" fill={T} />
        <path d="M6 10 l6-8 h12 l6 8z" fill={T} />
        <circle cx="9" cy="22" r="4" fill={P} />
        <circle cx="27" cy="22" r="4" fill={P} />
      </g>
    </svg>
  );
}

/** 2 — Comparez les dépanneurs disponibles et leurs prix sur la carte. */
export function ArtCompare() {
  useLang();
  const tag = (x: number, y: number, label: string, active?: boolean) => (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-22" y="-13" width="44" height="20" rx="10" fill={active ? C : '#fff'} stroke={active ? C : '#eadfcf'} strokeWidth="1.5" />
      <text x="0" y="1.5" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={active ? '#fff' : P} fontFamily="ui-sans-serif, system-ui">{label}</text>
    </g>
  );
  return (
    <svg viewBox="0 0 200 130" className="h-full w-full" role="img" aria-label={t('Carte avec plusieurs dépanneurs et leurs prix')}>
      <rect x="0" y="0" width="200" height="130" rx="18" fill={SAND} />
      <path d="M0 92 Q60 70 110 88 T200 76" stroke="#fff" strokeWidth="10" fill="none" />
      <path d="M70 0 Q80 60 60 130" stroke="#fff" strokeWidth="8" fill="none" />
      <path d="M150 0 L170 130" stroke="#fff" strokeWidth="6" fill="none" />
      <circle cx="100" cy="72" r="34" fill={T} opacity="0.08" />
      <Pin x={100} y={80} color={P} />
      <Truck x={22} y={34} s={0.7} />
      {tag(36, 22, '≈ 95 €')}
      <Truck x={132} y={44} s={0.7} />
      {tag(146, 32, '≈ 85 €', true)}
      <Truck x={118} y={100} s={0.7} />
      {tag(132, 96, '≈ 110 €')}
    </svg>
  );
}

/** 3 — Suivez son arrivée en temps réel. */
export function ArtTrack() {
  useLang();
  return (
    <svg viewBox="0 0 200 130" className="h-full w-full" role="img" aria-label={t('Dépanneuse en route vers vous avec le temps d\'arrivée')}>
      <rect x="0" y="0" width="200" height="130" rx="18" fill={MINT} />
      <path d="M30 104 C60 104 60 60 100 62 S150 30 168 34" stroke={T} strokeWidth="4" strokeDasharray="2 9" strokeLinecap="round" fill="none" />
      <Truck x={16} y={82} s={0.9} />
      <Pin x={170} y={44} />
      <g transform="translate(118 84)">
        <rect x="0" y="0" width="68" height="30" rx="10" fill="#fff" stroke="#d3e8e6" strokeWidth="1.5" />
        <circle cx="15" cy="15" r="6" fill={T} opacity="0.2" />
        <circle cx="15" cy="15" r="3" fill={T} />
        <text x="26" y="13" fontSize="7.5" fill="#78716c" fontFamily="ui-sans-serif, system-ui">{t('arrivée')}</text>
        <text x="26" y="24" fontSize="11" fontWeight="800" fill={P} fontFamily="ui-sans-serif, system-ui">{t('~12 min')}</text>
      </g>
    </svg>
  );
}

/** 4 — Réglez sur place, directement au dépanneur. */
export function ArtPay() {
  useLang();
  return (
    <svg viewBox="0 0 200 130" className="h-full w-full" role="img" aria-label={t('Paiement en espèces au dépanneur')}>
      <rect x="0" y="0" width="200" height="130" rx="18" fill={SAND} />
      <circle cx="100" cy="66" r="44" fill="#fff" />
      <g transform="translate(56 40) rotate(-8)">
        <rect x="0" y="0" width="80" height="44" rx="6" fill="#74b1ab" />
        <rect x="5" y="5" width="70" height="34" rx="4" fill="none" stroke="#fff" strokeWidth="1.5" opacity="0.7" />
        <circle cx="40" cy="22" r="10" fill="#fff" opacity="0.85" />
        <text x="40" y="26.5" textAnchor="middle" fontSize="13" fontWeight="800" fill={T} fontFamily="ui-sans-serif, system-ui">€</text>
      </g>
      <g transform="translate(66 56) rotate(6)">
        <rect x="0" y="0" width="80" height="44" rx="6" fill={T} />
        <rect x="5" y="5" width="70" height="34" rx="4" fill="none" stroke="#fff" strokeWidth="1.5" opacity="0.6" />
        <circle cx="40" cy="22" r="10" fill="#fff" opacity="0.9" />
        <text x="40" y="26.5" textAnchor="middle" fontSize="13" fontWeight="800" fill={T} fontFamily="ui-sans-serif, system-ui">€</text>
      </g>
      <g transform="translate(146 26)">
        <circle cx="12" cy="12" r="13" fill={C} />
        <path d="M6 12.5 l4 4 l8 -9" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
