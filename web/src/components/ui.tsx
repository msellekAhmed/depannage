'use client';
import clsx from 'clsx';
import Link from 'next/link';
import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, useEffect, useState } from 'react';
import { MONEY_STATUS, STATUS } from '@/lib/labels';
import { t, useLang } from '@/lib/i18n';

const BUTTON_VARIANTS = {
  primary: 'bg-brand-500 text-white hover:bg-brand-600',
  accent: 'bg-accent-500 text-white hover:bg-accent-600',
  secondary: 'border-2 border-brand-100 bg-white text-brand-700 hover:border-brand-300',
  ghost: 'text-brand-800 hover:bg-sand-100',
  danger: 'bg-red-600 text-white hover:bg-red-700',
};

export function Button({ variant = 'primary', size = 'md', busy, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BUTTON_VARIANTS; size?: 'sm' | 'md' | 'lg'; busy?: boolean }) {
  useLang();
  return (
    <button
      {...p}
      disabled={p.disabled || busy}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition active:translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
        { sm: 'px-3.5 py-1.5 text-sm', md: 'px-5 py-2.5 text-sm', lg: 'px-7 py-4 text-base' }[size],
        BUTTON_VARIANTS[variant],
        className,
      )}
    >
      {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export const Card = ({ className, children, ...p }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) => {
  useLang();
  return (
  <div {...p} className={clsx('rounded-[22px] border border-sand-200 bg-white p-5 shadow-card', className)}>{children}</div>
);
};

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  useLang();
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold text-brand-900">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-slate-500">{hint}</span>}
      {error && <span className="block text-xs text-red-600">{error}</span>}
    </label>
  );
}

const inputCls = 'w-full rounded-xl border-2 border-sand-200 bg-sand-50/60 px-3 py-2.5 text-sm text-brand-950 placeholder:text-slate-400 focus:border-brand-600 focus:bg-white focus:outline-none';
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => {
  useLang();
  return <input {...p} className={clsx(inputCls, p.className)} />;
};
/** Mot de passe avec bouton « œil » pour l'afficher ou le masquer. */
export const PasswordInput = ({ className, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) => {
  useLang();
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...p} type={show ? 'text' : 'password'} className={clsx(inputCls, 'pe-11', className)} />
      <button
        type="button"
        onClick={() => setShow(!show)}
        aria-label={show ? t('Masquer le mot de passe') : t('Afficher le mot de passe')}
        aria-pressed={show}
        data-testid="toggle-password"
        className="absolute inset-y-0 end-0 flex w-11 items-center justify-center rounded-e-xl text-slate-500 hover:text-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
      >
        {show ? (
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 3l18 18" /><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.1A9.8 9.8 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.2 4.1M6.1 6.1C3.8 7.8 2.5 12 2.5 12S6 19 12 19a9.6 9.6 0 0 0 4-.9" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" /><circle cx="12" cy="12" r="3" /></svg>
        )}
      </button>
    </div>
  );
};
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => {
  useLang();
  return <textarea rows={3} {...p} className={clsx(inputCls, p.className)} />;
};
export const Select = ({ options, placeholder, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { options: Record<string, string> | Array<[string, string]>; placeholder?: string }) => {
  useLang();
  return (
  <select {...p} className={clsx(inputCls, p.className)}>
    {placeholder && <option value="">{placeholder}</option>}
    {(Array.isArray(options) ? options : Object.entries(options)).map(([v, l]) => (
      <option key={v} value={v}>{l}</option>
    ))}
  </select>
);
};

const tones = { gray: 'bg-sand-100 text-slate-700', blue: 'bg-brand-100 text-brand-800', amber: 'bg-accent-100 text-accent-700', green: 'bg-emerald-100 text-emerald-800', red: 'bg-red-100 text-red-700' };
export const Badge = ({ tone = 'gray', children }: { tone?: keyof typeof tones; children: ReactNode }) => {
  useLang();
  return (
  <span className={clsx('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide', tones[tone])}>{children}</span>
);
};
export const StatusBadge = ({ status }: { status: string }) => {
  useLang();
  return <Badge tone={STATUS[status]?.tone ?? 'gray'}>{STATUS[status]?.label ?? status}</Badge>;
};

export const Alert = ({ tone = 'red', children }: { tone?: 'red' | 'amber' | 'green' | 'blue'; children: ReactNode }) =>
  {
  useLang();
  return children ? (
    <div
      role="alert"
      className={clsx('rounded-2xl border-s-4 px-4 py-3 text-sm', {
        red: 'border-red-500 bg-red-50 text-red-800',
        amber: 'border-accent-500 bg-accent-50 text-accent-700',
        green: 'border-emerald-500 bg-emerald-50 text-emerald-800',
        blue: 'border-brand-500 bg-brand-50 text-brand-900',
      }[tone])}
    >
      {children}
    </div>
  ) : null;
};

export const Spinner = () => {
  useLang();
  return <div className="flex justify-center p-10"><span className="h-8 w-8 animate-spin rounded-full border-4 border-accent-500 border-t-transparent" aria-label={t('Chargement')} /></div>;
};

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useLang();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-brand-900/30 p-4 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal aria-label={title} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[26px] border-t-8 border-accent-500 bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">{title}</h2>
          <button onClick={onClose} className="rounded-full p-1.5 text-slate-500 hover:bg-sand-100" aria-label={t('Fermer')}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Onglets soulignés (barre corail sous l'onglet actif). */
export function Tabs({ tabs, value, onChange }: { tabs: Array<[string, string]>; value: string; onChange: (v: string) => void }) {
  useLang();
  return (
    <div className="flex gap-6 overflow-x-auto border-b-2 border-sand-200" role="tablist">
      {tabs.map(([v, l]) => (
        <button
          key={v} role="tab" aria-selected={value === v} onClick={() => onChange(v)}
          className={clsx('-mb-0.5 whitespace-nowrap border-b-[3px] px-0.5 pb-2.5 pt-1 text-sm font-semibold transition', value === v ? 'border-accent-500 text-brand-950' : 'border-transparent text-slate-500 hover:text-brand-900')}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => {
  useLang();
  return <div className="rounded-[22px] border-2 border-dashed border-sand-300 bg-sand-50 p-8 text-center text-sm text-slate-500">{children}</div>;
};

export const PageHeader = ({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) => {
  useLang();
  return (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 className="font-display text-3xl font-bold tracking-tight text-brand-950">
        <span className="me-3 inline-block h-6 w-1.5 -translate-y-0.5 rounded-full bg-accent-500 align-middle" aria-hidden />
        {title}
      </h1>
      {subtitle && <div className="mt-1 text-sm text-slate-600">{subtitle}</div>}
    </div>
    {actions}
  </div>
);
};

export const Stat = ({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) => {
  useLang();
  return (
  <Card className="relative overflow-hidden p-4 ps-5">
    <span className="absolute inset-y-4 start-0 w-1 rounded-e-full bg-accent-500" aria-hidden />
    <div className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</div>
    <div className="mt-1 font-display text-2xl font-bold tabular-nums text-brand-950">{value}</div>
    {hint && <div className="text-xs text-slate-500">{hint}</div>}
  </Card>
);
};

export const LinkButton = ({ href, children, variant = 'primary' }: { href: string; children: ReactNode; variant?: 'primary' | 'secondary' | 'accent' }) => {
  useLang();
  return (
  <Link href={href} className={clsx('inline-flex items-center justify-center rounded-full px-5 py-2.5 text-sm font-semibold transition', BUTTON_VARIANTS[variant])}>
    {children}
  </Link>
);
};

export function Table({ head, rows, empty = t('Aucune donnée') }: { head: ReactNode[]; rows: ReactNode[][]; empty?: string }) {
  useLang();
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto rounded-[22px] border border-sand-200 bg-white shadow-card">
      <table className="min-w-full divide-y divide-sand-200 text-sm">
        <thead className="bg-brand-50"><tr>{head.map((h, i) => <th key={i} className="px-4 py-3 text-start text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-700">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-sand-100">{rows.map((r, i) => <tr key={i} className="hover:bg-sand-50">{r.map((c, j) => <td key={j} className="px-4 py-3 align-top text-brand-950">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export const MoneyBadge = ({ status }: { status: string }) => {
  useLang();
  const m = MONEY_STATUS[status];
  return <Badge tone={m?.tone ?? 'gray'}>{m?.label ?? status}</Badge>;
};
