'use client';
import clsx from 'clsx';
import Link from 'next/link';
import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, useEffect } from 'react';
import { MONEY_STATUS, STATUS } from '@/lib/labels';

export function Button({ variant = 'primary', size = 'md', busy, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent'; size?: 'sm' | 'md' | 'lg'; busy?: boolean }) {
  return (
    <button
      {...p}
      disabled={p.disabled || busy}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
        { sm: 'px-3 py-1.5 text-sm', md: 'px-4 py-2.5 text-sm', lg: 'px-6 py-4 text-base' }[size],
        {
          primary: 'bg-brand-600 text-white hover:bg-brand-700',
          accent: 'bg-accent-500 text-brand-900 hover:bg-accent-400',
          secondary: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
          ghost: 'text-slate-700 hover:bg-slate-100',
          danger: 'bg-red-600 text-white hover:bg-red-700',
        }[variant],
        className,
      )}
    >
      {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export const Card = ({ className, children, ...p }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) => (
  <div {...p} className={clsx('rounded-2xl border border-slate-200 bg-white p-5 shadow-sm', className)}>{children}</div>
);

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-slate-500">{hint}</span>}
      {error && <span className="block text-xs text-red-600">{error}</span>}
    </label>
  );
}

const inputCls = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100';
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={clsx(inputCls, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={clsx(inputCls, p.className)} />;
export const Select = ({ options, placeholder, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { options: Record<string, string> | Array<[string, string]>; placeholder?: string }) => (
  <select {...p} className={clsx(inputCls, p.className)}>
    {placeholder && <option value="">{placeholder}</option>}
    {(Array.isArray(options) ? options : Object.entries(options)).map(([v, l]) => (
      <option key={v} value={v}>{l}</option>
    ))}
  </select>
);

const tones = { gray: 'bg-slate-100 text-slate-700', blue: 'bg-brand-50 text-brand-700', amber: 'bg-amber-100 text-amber-800', green: 'bg-emerald-100 text-emerald-800', red: 'bg-red-100 text-red-700' };
export const Badge = ({ tone = 'gray', children }: { tone?: keyof typeof tones; children: ReactNode }) => (
  <span className={clsx('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone])}>{children}</span>
);
export const StatusBadge = ({ status }: { status: string }) => <Badge tone={STATUS[status]?.tone ?? 'gray'}>{STATUS[status]?.label ?? status}</Badge>;

export const Alert = ({ tone = 'red', children }: { tone?: 'red' | 'amber' | 'green' | 'blue'; children: ReactNode }) =>
  children ? (
    <div role="alert" className={clsx('rounded-xl px-4 py-3 text-sm', { red: 'bg-red-50 text-red-800', amber: 'bg-amber-50 text-amber-900', green: 'bg-emerald-50 text-emerald-800', blue: 'bg-brand-50 text-brand-900' }[tone])}>
      {children}
    </div>
  ) : null;

export const Spinner = () => <div className="flex justify-center p-10"><span className="h-8 w-8 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" aria-label="Chargement" /></div>;

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-slate-900/50 p-4 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal aria-label={title} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="Fermer">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: Array<[string, string]>; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
      {tabs.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className={clsx('whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium', value === v ? 'bg-white text-slate-900 shadow' : 'text-slate-600 hover:text-slate-900')}>
          {l}
        </button>
      ))}
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">{children}</div>;

export const PageHeader = ({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
    </div>
    {actions}
  </div>
);

export const Stat = ({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) => (
  <Card className="p-4">
    <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
    <div className="mt-1 text-2xl font-bold text-slate-900">{value}</div>
    {hint && <div className="text-xs text-slate-500">{hint}</div>}
  </Card>
);

export const LinkButton = ({ href, children, variant = 'primary' }: { href: string; children: ReactNode; variant?: 'primary' | 'secondary' | 'accent' }) => (
  <Link href={href} className={clsx('inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold', { primary: 'bg-brand-600 text-white hover:bg-brand-700', secondary: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50', accent: 'bg-accent-500 text-brand-900 hover:bg-accent-400' }[variant])}>
    {children}
  </Link>
);

export function Table({ head, rows, empty = 'Aucune donnée' }: { head: ReactNode[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50"><tr>{head.map((h, i) => <th key={i} className="px-4 py-3 text-left font-semibold text-slate-600">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{rows.map((r, i) => <tr key={i} className="hover:bg-slate-50">{r.map((c, j) => <td key={j} className="px-4 py-3 align-top text-slate-800">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export const MoneyBadge = ({ status }: { status: string }) => {
  const m = MONEY_STATUS[status];
  return <Badge tone={m?.tone ?? 'gray'}>{m?.label ?? status}</Badge>;
};
