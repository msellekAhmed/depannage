'use client';
import { t, useLang } from '@/lib/i18n';
export function Stars({ value, onChange, label }: { value: number; onChange?: (v: number) => void; label?: string }) {
  useLang();
  return (
    <div className="flex items-center justify-between gap-3">
      {label && <span className="text-sm">{label}</span>}
      <div className="flex" role={onChange ? 'radiogroup' : undefined} aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" disabled={!onChange} onClick={() => onChange?.(n)} aria-label={t('{n} sur 5', { n })} className={`text-2xl ${n <= value ? 'text-accent-500' : 'text-slate-300'} disabled:cursor-default`}>
            ★
          </button>
        ))}
      </div>
    </div>
  );
}
