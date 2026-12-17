'use client';
import { Button } from '../ui';

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }

export function Pager({ data, onPage }: { data: Paged<unknown> | null; onPage: (p: number) => void }) {
  if (!data || data.total <= data.pageSize) return null;
  const pages = Math.ceil(data.total / data.pageSize);
  return (
    <div className="flex items-center justify-end gap-2 text-sm">
      <Button size="sm" variant="secondary" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>Précédent</Button>
      <span>Page {data.page} / {pages} · {data.total} résultats</span>
      <Button size="sm" variant="secondary" disabled={data.page >= pages} onClick={() => onPage(data.page + 1)}>Suivant</Button>
    </div>
  );
}
