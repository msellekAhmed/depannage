'use client';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Chat } from '@/components/Chat';
import { DynamicMap } from '@/components/DynamicMap';
import { Guard } from '@/components/Guard';
import { PriceBreakdown } from '@/components/PriceBreakdown';
import { MapProvider, ProviderPicker } from '@/components/ProviderPicker';
import { Stars } from '@/components/Stars';
import { Alert, Badge, Button, Card, Field, Modal, Spinner, StatusBadge, Textarea } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { dateTime, eur, minutes } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { CATEGORY_ICONS, eventLabel, LOCATION_TYPES, STATUS } from '@/lib/labels';
import { useRealtime } from '@/lib/realtime';
import { t, useLang, tServer } from '@/lib/i18n';

interface QuoteItem { label: string; totalHtCents: number; quantity: number; unitPriceCents: number; kind: string; isAdditional: boolean }
interface Quote { id: string; version: number; kind: string; status: string; priceType: string; reason?: string; subtotalHtCents: number; vatCents: number; totalTtcCents: number; items: QuoteItem[]; proposedAt: string }
interface Detail { currency?: string;
  id: string; reference: string; status: string; category: string; address: string; locationType: string; lat: number; lng: number; destAddress?: string; destLat?: number; destLng?: number;
  description?: string; dangerReported: boolean; createdAt: string; cancellationReason?: string; failureReason?: string;
  estimateMinCents: number | null; estimateMaxCents: number | null; recommendedPriceCents: number | null;
  service: { name: string; code: string }; vehicle: { brand: string; model: string; plate?: string };
  provider: null | { firstName: string; lastName: string; company: string | null; ratingAvg: number; ratingCount: number };
  intervention: null | { etaSeconds?: number; providerVehicle?: { type: string; plate: string; brand?: string; model?: string }; customerConfirmedAt?: string; completedAt?: string };
  quotes: Quote[];
  payment: { method: 'CASH'; platformFeesCents: number; agreedPriceCents: number | null; finalPriceCents: number | null };
  review: null | { overall: number; comment?: string };
  tracking: null | { lat: number; lng: number; at: string; etaSeconds?: number };
  /** Trajet parcouru par le dépanneur depuis l'acceptation */
  trail?: Array<[number, number]>;
  cancellationPreview: { feeCents: number; allowed: boolean };
  selection: null | {
    awaitingChoice: boolean;
    provider: null | { id: string; name: string; company: string | null; ratingAvg: number; ratingCount: number };
    responseExpiresAt: string | null;
    declinedCount: number;
  };
}
interface Ev { id: string; type: string; createdAt: string; toStatus?: string; payload?: Record<string, unknown> }

const PROGRESS = ['SEARCHING', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'IN_PROGRESS', 'COMPLETED'];
const STAGE: Record<string, number> = { PENDING: 0, SEARCHING: 0, OFFERED: 0, ACCEPTED: 1, EN_ROUTE: 2, ARRIVED: 3, DIAGNOSIS: 4, AWAITING_APPROVAL: 4, APPROVED: 4, IN_PROGRESS: 5, COMPLETED: 6 };
const MESSAGES: Record<string, string> = { // traduits à l'affichage (t)
  PENDING: 'Votre demande est enregistrée.',
  SEARCHING: 'Recherche de votre dépanneur…',
  OFFERED: 'Un dépanneur examine votre demande…',
  ACCEPTED: 'Un dépanneur a accepté votre demande et vous a annoncé son prix.',
  EN_ROUTE: 'Votre dépanneur est en route.',
  ARRIVED: 'Votre dépanneur est arrivé.',
  DIAGNOSIS: 'Diagnostic en cours.',
  AWAITING_APPROVAL: 'Un nouveau devis attend votre accord.',
  APPROVED: 'Devis accepté — l’intervention va commencer.',
  IN_PROGRESS: 'Intervention en cours.',
  COMPLETED: 'Intervention terminée — réglez le dépanneur en espèces.',
  CANCELLED: 'Demande annulée.',
  FAILED: 'L’intervention n’a pas pu aboutir.',
  DISPUTED: 'Litige en cours de traitement par notre support.',
};

export default function RequestPage() {
  useLang();
  return (
    <Guard>
      <Inner />
    </Guard>
  );
}

function Inner() {
  useLang();
  const { id } = useParams<{ id: string }>();
  const d = useApi<Detail>(`/requests/${id}`);
  const events = useApi<Ev[]>(`/requests/${id}/events`);
  const search = useApi<{ contacted: number; round: number; radiusKm?: number }>(`/requests/${id}/offers`);
  const [tracking, setTracking] = useState<Detail['tracking']>(null);
  const [trail, setTrail] = useState<Array<[number, number]>>([]);
  // Rafraîchit l'indication « mise à jour il y a … »
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 15_000);
    return () => clearInterval(t);
  }, []);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [contact, setContact] = useState<{ name: string; phone: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const reload = useCallback(() => {
    void d.reload();
    void events.reload();
    void search.reload();
  }, [d, events, search]);
  useRealtime(
    {
      'request:status': (p: { requestId: string }) => p.requestId === id && reload(),
      'request:choose_provider': (p: { requestId: string }) => p.requestId === id && reload(),
      'tracking:update': (p: { requestId: string; lat: number; lng: number; at: string; etaSeconds?: number }) => {
        if (p.requestId !== id) return;
        setTracking(p);
        // Arrondi identique au trajet renvoyé par l'API (fusion sans doublon)
        setTrail((t) => [...t.slice(-299), [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lng * 1e5) / 1e5]]);
      },
    },
    { requestId: id, onResync: reload },
  );

  if (!d.data) return d.error ? <div className="p-10 text-center text-red-600">{d.error.message}</div> : <Spinner />;
  const r = d.data;
  // Point le plus récent : temps réel, sinon chargement de la page
  const track = tracking && (!r.tracking || tracking.at >= r.tracking.at) ? tracking : r.tracking;
  const fullTrail = mergeTrail(r.trail ?? [], trail);
  const proposed = r.quotes.find((q) => q.status === 'PROPOSED');
  const accepted = [...r.quotes].reverse().find((q) => q.status === 'ACCEPTED');
  const isLive = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'].includes(r.status);
  const terminal = ['CANCELLED', 'FAILED'].includes(r.status);

  const act = async (fn: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await fn();
      reload();
    } catch (e) {
      setActionError((e as ApiError).message);
    }
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-[1fr,380px]">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm text-slate-500">{t('Demande {reference} · {v}', { reference: r.reference, v: dateTime(r.createdAt) })}</div>
            <h1 className="text-2xl font-bold">{CATEGORY_ICONS[r.category]} {tServer(r.service.name)}</h1>
          </div>
          <StatusBadge status={r.status} />
        </div>

        {r.dangerReported && isLive && <Alert tone="amber">{t('⚠️ Restez en sécurité, à l’écart de la circulation.')}</Alert>}

        <Card className="space-y-4">
          <div className="text-lg font-semibold">{r.selection?.awaitingChoice ? t('Choisissez un autre dépanneur pour continuer.') : r.selection?.provider && ['SEARCHING', 'OFFERED'].includes(r.status) ? t('Votre dépanneur examine votre demande…') : t(MESSAGES[r.status] ?? '')}</div>
          {!terminal && (
            <div className="flex gap-1">
              {PROGRESS.map((s, i) => (
                <div key={s} className="flex-1">
                  <div className={`h-2 rounded-full ${i <= (STAGE[r.status] ?? -1) ? 'bg-brand-600' : 'bg-slate-200'}`} />
                  <div className="mt-1 hidden text-[10px] text-slate-500 md:block">{STATUS[s]?.label}</div>
                </div>
              ))}
            </div>
          )}
          {r.selection && !r.selection.awaitingChoice && r.selection.provider && (
            <WaitingFor provider={r.selection.provider} expiresAt={r.selection.responseExpiresAt} />
          )}
          {!r.selection && ['SEARCHING', 'OFFERED', 'PENDING'].includes(r.status) && (
            <div className="flex items-center gap-3 text-sm text-slate-600">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
              {search.data ? t('{contacted} professionnel(s) sollicité(s) · rayon {v} km', { contacted: search.data.contacted, v: search.data.radiusKm ?? '—' }) : t('Recherche en cours')}
            </div>
          )}
          {r.status === 'CANCELLED' && <div className="text-sm text-slate-600">{r.cancellationReason === 'NO_PROVIDER_AVAILABLE' ? t('Aucun professionnel n’était disponible. Vous n’avez rien à régler.') : t('Motif : {v} · Annulation gratuite', { v: r.cancellationReason ?? '—' })}</div>}
          {r.status === 'FAILED' && <div className="text-sm text-slate-600">{r.failureReason}</div>}
          {isLive && track?.etaSeconds != null && r.status === 'EN_ROUTE' && <div className="text-3xl font-black text-brand-700">{t('Arrivée dans ~{v}', { v: minutes(track.etaSeconds) })}</div>}
        </Card>

        {r.selection?.awaitingChoice && <ChooseAgain currency={r.currency} id={r.id} center={[r.lat, r.lng]} declined={r.selection.declinedCount} onDone={reload} />}

        <DynamicMap
          center={[r.lat, r.lng]}
          zoom={15}
          className="h-80"
          markers={[
            { id: 'me', lat: r.lat, lng: r.lng, icon: 'car', label: t('Votre véhicule') },
            ...(track && isLive ? [{ id: 'pro', lat: track.lat, lng: track.lng, icon: 'truck' as const, label: t('Votre dépanneur') }] : []),
            ...(r.destLat && r.destLng ? [{ id: 'dest', lat: r.destLat, lng: r.destLng, icon: 'dest' as const, label: r.destAddress }] : []),
          ]}
          trail={track && isLive ? [...fullTrail, [track.lat, track.lng]] : undefined}
          line={track && isLive && ['ACCEPTED', 'EN_ROUTE'].includes(r.status) ? [[track.lat, track.lng], [r.lat, r.lng]] : undefined}
          // Cadrage sur le dépanneur et le véhicule, recalculé quand le dépanneur s'est déplacé d'environ 1 km
          fit={track && isLive ? [[round2(track.lat), round2(track.lng)], [r.lat, r.lng]] : undefined}
        />
        {isLive && (
          <p className="-mt-3 text-sm text-slate-500" data-testid="tracking-status">
            {track ? <>{t('🛻 Position de votre dépanneur en direct · mise à jour {v}', { v: since(track.at) })}</> : t('La position de votre dépanneur s’affichera dès qu’il partagera sa localisation.')}
          </p>
        )}

        {proposed && (
          <Card className="space-y-4 border-amber-300 ring-2 ring-amber-200">
            <div className="flex items-center gap-2"><Badge tone="amber">{t('Nouveau devis')}</Badge><span className="font-semibold">{t('Votre accord est nécessaire')}</span></div>
            {proposed.reason && <p className="text-sm text-slate-700">{t('Motif du dépanneur : « {reason} »', { reason: proposed.reason })}</p>}
            <PriceBreakdown quote={proposed} currency={r.currency} />
            {accepted && <p className="text-sm text-slate-500">{t('Prix convenu jusqu’ici : {v} TTC · à régler en espèces sur place', { v: eur(accepted.totalTtcCents, r.currency) })}</p>}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => act(() => api(`/quotes/${proposed.id}/approve`, { method: 'POST' }))}>{t('Accepter le devis')}</Button>
              <Button variant="secondary" onClick={() => act(() => api(`/quotes/${proposed.id}/reject`, { method: 'POST' }))}>{t('Refuser')}</Button>
            </div>
            <p className="text-xs text-slate-500">{t('En cas de refus, le dépanneur ne réalisera pas les travaux supplémentaires et le prix convenu reste inchangé. Vous pouvez aussi annuler gratuitement ou contacter l’assistance.')}</p>
          </Card>
        )}

        <PriceCard r={r} />

        {r.status === 'COMPLETED' && !r.intervention?.customerConfirmedAt && (
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm">{t('L’intervention s’est bien déroulée ?')}</span>
            <Button variant="secondary" onClick={() => act(() => api(`/interventions/${r.id}/confirm`, { method: 'POST' }))}>{t('Je confirme la fin de l’intervention')}</Button>
          </Card>
        )}

        {r.status === 'COMPLETED' && !r.review && <ReviewForm id={r.id} onDone={reload} />}
        {r.review && <Card><div className="text-sm text-slate-500">{t('Votre avis')}</div><Stars value={r.review.overall} />{r.review.comment && <p className="mt-1 text-sm">{r.review.comment}</p>}</Card>}

        <Alert>{actionError}</Alert>

        <Card>
          <h2 className="mb-3 font-semibold">{t('Historique')}</h2>
          <ol className="space-y-2 border-s-2 border-slate-200 ps-4">
            {events.data?.map((e) => (
              <li key={e.id} className="text-sm">
                <span className="text-slate-500">{dateTime(e.createdAt)}</span> — {eventLabel(e.type, e.toStatus)}
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <aside className="space-y-4">
        {r.provider && (
          <Card className="space-y-2">
            <div className="text-xs uppercase tracking-wide text-slate-500">{t('Votre dépanneur')}</div>
            <div className="text-lg font-bold">{r.provider.firstName} {r.provider.lastName}</div>
            {r.provider.company && <div className="text-sm text-slate-600">{r.provider.company}</div>}
            <div className="text-sm">★ {r.provider.ratingCount ? r.provider.ratingAvg.toFixed(1) : t('Nouveau')} <span className="text-slate-500">{t('({v} avis)', { v: r.provider.ratingCount })}</span></div>
            {r.intervention?.providerVehicle && <div className="text-sm text-slate-600">{r.intervention.providerVehicle.brand} {r.intervention.providerVehicle.model} · <strong>{r.intervention.providerVehicle.plate}</strong></div>}
            {isLive && (
              <div className="pt-2">
                {contact ? (
                  <a href={`tel:${contact.phone}`} className="inline-flex w-full items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white">{t('📞 Appeler {name} ({phone})', { name: contact.name, phone: contact.phone })}</a>
                ) : (
                  <Button variant="secondary" className="w-full" onClick={() => act(async () => setContact(await api(`/requests/${r.id}/contact`)))}>{t('📞 Appeler le dépanneur')}</Button>
                )}
              </div>
            )}
          </Card>
        )}
        {r.provider && (
          <Card>
            <h2 className="mb-2 font-semibold">{t('Messages')}</h2>
            <Chat requestId={r.id} enabled={isLive || r.status === 'COMPLETED'} presets={['WAITING_ENTRANCE', 'IN_PARKING', 'BREAKDOWN_DETAILS', 'CANNOT_FIND_VEHICLE']} />
          </Card>
        )}
        <Card className="space-y-2 text-sm">
          <div className="font-semibold">{t('Détails')}</div>
          <div>📍 {r.address} <span className="text-slate-500">({LOCATION_TYPES[r.locationType]})</span></div>
          {r.destAddress && <div>🏁 {r.destAddress}</div>}
          <div>🚗 {r.vehicle.brand} {r.vehicle.model} {r.vehicle.plate}</div>
          {r.description && <div className="text-slate-600">{r.description}</div>}
        </Card>
        {r.cancellationPreview.allowed && (
          <Button variant="ghost" className="w-full text-red-600" onClick={() => setCancelOpen(true)}>{t('Annuler la demande')}</Button>
        )}
        <a href={`/compte?tab=support&request=${r.id}`} className="block text-center text-sm text-slate-500 hover:underline">{t('Un problème ? Contacter l’assistance')}</a>
      </aside>

      <CancelModal open={cancelOpen} onClose={() => setCancelOpen(false)} id={r.id} onDone={reload} />
    </div>
  );
}

/** Le dépanneur choisi par le client a un délai pour répondre. */
function WaitingFor({ provider, expiresAt }: { provider: { name: string; company: string | null; ratingAvg: number; ratingCount: number }; expiresAt: string | null }) {
  useLang();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = expiresAt ? Math.max(0, Math.round((new Date(expiresAt).getTime() - now) / 1000)) : null;
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-brand-50 p-3 text-sm text-brand-800">
      <span className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
      <span className="flex-1">
        {t('Demande envoyée à')}{' '}<strong>{provider.name}</strong>{provider.company ? ` (${provider.company})` : ''}{provider.ratingCount ? ` · ★ ${provider.ratingAvg.toFixed(1)}` : ''}{' '}{t('— en attente de sa réponse…')}
      </span>
      {left != null && <span className="rounded-full bg-white px-3 py-1 font-display font-bold tabular-nums">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>}
    </div>
  );
}

/** Le dépanneur choisi a refusé ou n'a pas répondu : le client en choisit un autre, ou laisse la plateforme choisir. */
function ChooseAgain({ id, center, declined, onDone, currency }: { id: string; center: [number, number]; declined: number; onDone: () => void; currency?: string }) {
  useLang();
  const [providers, setProviders] = useState<MapProvider[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const m = await api<{ providers: MapProvider[] }>(`/requests/${id}/providers-map`);
      setProviders(m.providers);
      setPick((cur) => (cur && m.providers.some((p) => p.id === cur && p.selectable) ? cur : m.providers.find((p) => p.selectable)?.id ?? null));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const run = async (path: string, body?: unknown) => {
    setBusy(true);
    setError(null);
    try {
      await api(path, { body: body ?? {} });
      onDone();
    } catch (e) {
      setError((e as Error).message);
      await load();
    } finally {
      setBusy(false);
    }
  };
  const chosen = providers?.find((p) => p.id === pick) ?? null;
  return (
    <Card className="space-y-4 border-accent-200">
      <div>
        <h2 className="text-lg font-semibold">{t('Choisissez un autre dépanneur')}</h2>
        <p className="text-sm text-slate-600">{t('{v} Votre demande reste active : choisissez-en un autre, ou laissez-nous trouver le plus proche.', { v: declined > 0 ? t('Le dépanneur choisi n’a pas pu prendre votre demande (refus ou absence de réponse).') : t('Le dépanneur choisi n’est plus disponible.') })}</p>
      </div>
      {providers ? <ProviderPicker center={center} currency={currency} providers={providers} selectedId={pick} onSelect={setPick} /> : <Spinner />}
      <Alert>{error}</Alert>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={load}>{t('↻ Actualiser')}</Button>
        <Button variant="secondary" busy={busy} onClick={() => run(`/requests/${id}/auto-dispatch`)}>{t('Laisser la plateforme choisir')}</Button>
        <Button variant="accent" busy={busy} disabled={!chosen?.selectable} onClick={() => run(`/requests/${id}/select-provider`, { providerId: pick })}>
          {chosen ? t('Envoyer à {name}', { name: chosen.name }) : t('Choisir un dépanneur')}
        </Button>
      </div>
    </Card>
  );
}

/** Prix : estimation → prix annoncé par le dépanneur → montant réglé en espèces. Aucun frais de service. */
function PriceCard({ r }: { r: Detail }) {
  useLang();
  const { agreedPriceCents: agreed, finalPriceCents: final } = r.payment;
  const searching = ['PENDING', 'SEARCHING', 'OFFERED'].includes(r.status);
  if (['CANCELLED', 'FAILED'].includes(r.status) && final == null) return null;
  return (
    <Card className="overflow-hidden p-0">
      <div className="grid sm:grid-cols-[1fr,auto]">
        <div className="space-y-1 p-5">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-accent-600">
            {final != null ? t('Montant à régler au dépanneur') : agreed != null ? t('Prix annoncé par votre dépanneur') : t('Estimation')}
          </div>
          <div className="font-display text-3xl font-bold tabular-nums text-brand-900">
            {final != null ? eur(final, r.currency) : agreed != null ? eur(agreed, r.currency) : r.estimateMinCents != null ? (r.estimateMinCents === r.estimateMaxCents ? eur(r.estimateMinCents, r.currency) : `${eur(r.estimateMinCents, r.currency)} – ${eur(r.estimateMaxCents, r.currency)}`) : '—'}
          </div>
          <p className="text-sm text-slate-600">
            {final != null
              ? t('Réglez ce montant directement au dépanneur, en espèces. Aucun paiement ne transite par l’application.')
              : agreed != null
                ? t('Prix ferme TTC, à régler en espèces à la fin de l’intervention. Tout supplément sur place nécessitera votre accord.')
                : searching
                  ? t('Le dépanneur qui accepte vous annoncera son prix ferme avant de partir.')
                  : t('Fourchette indicative.')}
          </p>
          {final != null && agreed != null && final < agreed && <p className="text-xs text-emerald-700">{t('Le dépanneur a appliqué un montant inférieur au prix convenu ({v}).', { v: eur(agreed, r.currency) })}</p>}
        </div>
        <div className="flex flex-row gap-2 border-t border-sand-200 bg-sand-50 p-5 text-xs font-semibold text-brand-800 sm:flex-col sm:border-s sm:border-t-0">
          <span>{t('💶 Espèces')}</span><span>{t('0 € de frais')}</span><span>{t('Annulation gratuite')}</span>
        </div>
      </div>
    </Card>
  );
}

function CancelModal({ open, onClose, id, onDone }: { open: boolean; onClose: () => void; id: string; onDone: () => void }) {
  useLang();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/requests/${id}/cancel`, { body: { reason } });
      onClose();
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={t('Annuler la demande')}>
      <div className="space-y-4">
        <Alert tone="green">{t('L’annulation est gratuite. Prévenez si possible votre dépanneur via la messagerie.')}</Alert>
        <Field label={t('Motif')}><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('Ex. : véhicule redémarré, assistance trouvée…')} /></Field>
        <Alert>{error}</Alert>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('Retour')}</Button>
          <Button variant="danger" busy={busy} disabled={reason.trim().length < 2} onClick={submit}>{t('Confirmer l’annulation')}</Button>
        </div>
      </div>
    </Modal>
  );
}

function ReviewForm({ id, onDone }: { id: string; onDone: () => void }) {
  useLang();
  const [s, setS] = useState({ punctuality: 0, professionalism: 0, quality: 0, communication: 0 });
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    try {
      await api(`/requests/${id}/review`, { body: { ...s, comment: comment || undefined } });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">{t('Notez votre dépanneur')}</h2>
      <Stars label={t('Ponctualité')} value={s.punctuality} onChange={(v) => setS({ ...s, punctuality: v })} />
      <Stars label={t('Professionnalisme')} value={s.professionalism} onChange={(v) => setS({ ...s, professionalism: v })} />
      <Stars label={t('Qualité de l’intervention')} value={s.quality} onChange={(v) => setS({ ...s, quality: v })} />
      <Stars label={t('Communication')} value={s.communication} onChange={(v) => setS({ ...s, communication: v })} />
      <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t('Un commentaire (facultatif)')} maxLength={1000} />
      <Alert>{error}</Alert>
      <Button onClick={submit} disabled={Object.values(s).some((v) => v === 0)}>{t('Publier mon avis')}</Button>
    </Card>
  );
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Trajet chargé avec la page + points reçus en temps réel ensuite (sans doublon). */
function mergeTrail(initial: Array<[number, number]>, live: Array<[number, number]>): Array<[number, number]> {
  if (!live.length) return initial;
  const last = initial.at(-1);
  const start = last ? live.findIndex((p) => p[0] === last[0] && p[1] === last[1]) + 1 : 0;
  return [...initial, ...live.slice(start)].slice(-300);
}

function since(at: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 1000));
  if (s < 20) return t('à l’instant');
  if (s < 90) return t('il y a {s} s', { s });
  return t('il y a {v} min', { v: Math.round(s / 60) });
}
