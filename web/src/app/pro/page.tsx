'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Guard } from '@/components/Guard';
import { Offer, OfferCard } from '@/components/OfferCard';
import { Stars } from '@/components/Stars';
import { Alert, Badge, Button, Card, Empty, LinkButton, PageHeader, Spinner, Stat, StatusBadge, Table, Tabs } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateTime, eur } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { blockerLabel, CATEGORY_ICONS, DOC_TYPES, VERIFICATION } from '@/lib/labels';
import { useRealtime } from '@/lib/realtime';
import { t, useLang, tServer } from '@/lib/i18n';

interface Me { id: string; documentsRequired?: boolean; kind: string; verificationStatus: string; availability: string; blockers: string[]; missingDocuments: string[]; serviceDocumentGaps: Array<{ name: string; missing: string[] }>; ratingAvg: number; ratingCount: number; activeVehicleId?: string; ownedVehicles: Array<{ id: string; plate: string; type: string }>; companyVehicles: Array<{ id: string; plate: string; type: string }>; company?: { legalName: string }; liveLocation?: LiveLocation }
interface LiveLocation { enabled: boolean; radiusKm: number; source: 'GPS' | 'AREA' | null; lastLocationAt: string | null; active: boolean; maxAgeSec: number }
interface Mission { id: string; reference: string; currency?: string; status: string; category: string; address: string; createdAt: string; service: { name: string }; vehicle: { brand: string; model: string }; quotes: Array<{ totalTtcCents: number; status: string }>; intervention?: { finalPriceCents: number | null; completedAt: string | null } | null }
const agreedOf = (m: Mission) => m.quotes.find((q) => q.status === 'ACCEPTED')?.totalTtcCents ?? null;

export default function ProPage() {
  useLang();
  const { user } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (user && !user.roles.includes('PROVIDER') && user.roles.includes('COMPANY_ADMIN')) router.replace('/pro/entreprise');
  }, [user, router]);
  return (
    <Guard roles={['PROVIDER', 'COMPANY_ADMIN']}>
      {user?.roles.includes('PROVIDER') ? <Dashboard /> : <Spinner />}
    </Guard>
  );
}

function Dashboard() {
  useLang();
  const me = useApi<Me>('/providers/me');
  const offers = useApi<Offer[]>('/providers/missions?scope=offers');
  const active = useApi<Mission[]>('/providers/missions?scope=active');
  const [tab, setTab] = useState('missions');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();
  const audio = useRef<HTMLAudioElement | null>(null);

  const refresh = useCallback(() => {
    void me.reload();
    void offers.reload();
    void active.reload();
  }, [me, offers, active]);

  useRealtime(
    {
      'offer:new': (o: Offer) => {
        offers.setData((d) => (d?.some((x) => x.offerId === o.offerId) ? d : [o, ...(d ?? [])]));
        audio.current?.play().catch(() => undefined);
        if ('Notification' in window && Notification.permission === 'granted') new Notification(t('Nouvelle mission'), { body: o.service.name });
      },
      'offer:expired': (p: { offerId: string }) => offers.setData((d) => d?.filter((x) => x.offerId !== p.offerId) ?? null),
      'mission:assigned': () => refresh(),
      'request:status': () => { void active.reload(); void me.reload(); },
    },
    { onResync: refresh },
  );

  // Position périodique tant que le professionnel est en ligne ou en mission :
  // - en ligne : réception des demandes autour de sa position (si activée) ;
  // - en mission : le client suit son déplacement en direct.
  // + signal de présence chaque minute (sur ordinateur la position change rarement : sans ce signal,
  // le pro serait mis hors ligne au bout de 15 min et n'apparaîtrait plus « disponible » aux clients)
  const [gps, setGps] = useState<{ at: number | null; error: string | null }>({ at: null, error: null });
  const availability = me.data?.availability;
  useEffect(() => {
    if (!availability || availability === 'HORS_LIGNE') return;
    // Sans GPS (ordinateur, localisation refusée) : simple signal de présence
    if (!navigator.geolocation) {
      setGps({ at: null, error: t('Localisation non disponible sur cet appareil.') });
      const beat = setInterval(() => void api('/providers/heartbeat', { body: {} }).catch(() => undefined), 60_000);
      return () => clearInterval(beat);
    }
    let last: { lat: number; lng: number } | null = null;
    let lastSent = 0;
    let first = true;
    const send = (lat: number, lng: number, force = false) => {
      last = { lat, lng };
      // Au plus un envoi toutes les 10 s (le GPS peut émettre plusieurs positions par seconde)
      if (!force && Date.now() - lastSent < 10_000) return;
      lastSent = Date.now();
      void api('/providers/location', { body: { lat, lng } })
        .then(() => {
          setGps({ at: Date.now(), error: null });
          if (first) { first = false; void me.reload(); }
        })
        .catch(() => undefined);
    };
    const onError = (e: GeolocationPositionError) => {
      if (e.code === e.PERMISSION_DENIED) setGps((g) => ({ ...g, error: t('Localisation refusée : autorisez-la dans votre navigateur pour recevoir les demandes autour de vous.') }));
    };
    const id = navigator.geolocation.watchPosition((p) => send(p.coords.latitude, p.coords.longitude), onError, { enableHighAccuracy: true, maximumAge: 30_000 });
    const beat = setInterval(() => {
      navigator.geolocation.getCurrentPosition(
        (p) => send(p.coords.latitude, p.coords.longitude, true),
        (e) => { onError(e); if (last) send(last.lat, last.lng, true); else void api('/providers/heartbeat', { body: {} }).catch(() => undefined); },
        { maximumAge: 60_000, timeout: 15_000 },
      );
    }, 60_000);
    return () => { navigator.geolocation.clearWatch(id); clearInterval(beat); };
  }, [availability]); // eslint-disable-line react-hooks/exhaustive-deps

  const setAvailability = async (status: 'EN_LIGNE' | 'HORS_LIGNE', vehicleId?: string) => {
    setError(null);
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
    const pos = status === 'EN_LIGNE' ? await new Promise<GeolocationPosition | null>((res) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(res, () => res(null), { enableHighAccuracy: true, timeout: 10_000 }) : res(null)) : null;
    try {
      await api('/providers/availability', { method: 'PATCH', body: { status, ...(pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude } : {}), ...(vehicleId ? { vehicleId } : {}) } });
      void me.reload();
    } catch (e) {
      const ae = e as ApiError;
      const blockers = (ae.details as { blockers?: string[] })?.blockers;
      setError(blockers ? `${ae.message} : ${blockers.map(blockerLabel).join(', ')}` : ae.message);
    }
  };

  const respond = async (o: Offer, accept: boolean, priceCents?: number) => {
    setBusy(o.offerId);
    setError(null);
    try {
      if (accept) {
        const r = await api<{ requestId: string }>(`/providers/missions/${o.offerId}/accept`, { body: { priceCents } });
        router.push(`/pro/missions/${r.requestId}`);
      } else {
        await api(`/providers/missions/${o.offerId}/reject`, { body: {} });
      }
      offers.setData((d) => d?.filter((x) => x.offerId !== o.offerId) ?? null);
    } catch (e) {
      setError((e as Error).message);
      void offers.reload();
    } finally {
      setBusy(null);
    }
  };

  if (!me.data) return me.error ? <div className="p-10 text-center">{me.error.message} — <Link className="text-brand-700 underline" href="/pro/inscription">{t('créer mon profil professionnel')}</Link></div> : <Spinner />;
  const p = me.data;
  const vehicles = [...p.ownedVehicles, ...p.companyVehicles];
  const approved = p.verificationStatus === 'APPROUVE';

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audio} src="data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=" preload="auto" />
      <PageHeader
        title={t('Espace professionnel')}
        subtitle={<>{t('Statut du dossier :')}{' '}<Badge tone={approved ? 'green' : 'amber'}>{VERIFICATION[p.verificationStatus]}</Badge>{p.company && <> · {p.company.legalName}</>}</>}
        actions={<LinkButton href="/pro/onboarding" variant="secondary">{t('Mon dossier')}</LinkButton>}
      />

      {!approved && <Alert tone="amber">{t('Votre dossier doit être validé avant de recevoir des missions.')}{' '}<Link href="/pro/onboarding" className="underline">{t('Compléter mon dossier')}</Link></Alert>}
      {approved && p.blockers.length > 0 && <Alert tone="amber">{t('Vous ne pouvez pas passer en ligne :')}{' '}{p.blockers.map(blockerLabel).join(' · ')}</Alert>}
      {p.serviceDocumentGaps?.length > 0 && (
        <Alert tone={p.documentsRequired ? 'amber' : 'blue'}>
          {p.documentsRequired
            ? <>{t('⚠️ Vous n’apparaissez pas comme disponible pour :')}{' '}{p.serviceDocumentGaps.map((g) => `${tServer(g.name)} (${g.missing.map((d) => DOC_TYPES[d] ?? d).join(', ')})`).join(' · ')}{t('. Ce justificatif est exigé par la réglementation pour ce service.')}</>
            : <>{t('📄 Rappel : certificat à ajouter pour')}{' '}{p.serviceDocumentGaps.map((g) => `${tServer(g.name)} (${g.missing.map((d) => DOC_TYPES[d] ?? d).join(', ')})`).join(' · ')}{t('. Vous restez visible et recevez ces demandes, mais il pourra devenir obligatoire.')}</>}{' '}
          <Link href="/pro/onboarding" className="font-semibold underline">{t('Ajouter le justificatif')}</Link>
        </Alert>
      )}
      {p.missingDocuments?.length > 0 && (
        <Alert tone="blue">
          {t('📄 Rappel : pensez à ajouter vos justificatifs (')}{p.missingDocuments.map((d) => DOC_TYPES[d] ?? d).join(', ')}{t('). Ils rassurent les clients et accélèrent la validation de votre dossier.')}{' '}
          <Link href="/pro/onboarding" className="font-semibold underline">{t('Ajouter mes justificatifs')}</Link>
        </Alert>
      )}

      <Card className="my-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`h-4 w-4 rounded-full ${p.availability === 'EN_LIGNE' ? 'bg-emerald-500' : p.availability === 'OCCUPE' ? 'bg-amber-500' : 'bg-slate-400'}`} />
          <div>
            <div className="text-lg font-bold">{p.availability === 'EN_LIGNE' ? t('En ligne — vous recevez des missions') : p.availability === 'OCCUPE' ? t('Occupé — mission en cours') : t('Hors ligne')}</div>
            <div className="text-sm text-slate-500">{t('★ {v} ({v2} avis)', { v: p.ratingCount ? p.ratingAvg.toFixed(1) : '—', v2: p.ratingCount })}</div>
          </div>
        </div>
        {p.availability !== 'OCCUPE' && (
          <div className="flex items-center gap-2">
            {p.availability === 'HORS_LIGNE' && vehicles.length > 1 && (
              <select id="veh" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" defaultValue={p.activeVehicleId ?? vehicles[0].id}>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
              </select>
            )}
            {p.availability === 'EN_LIGNE' ? (
              <Button variant="secondary" size="lg" onClick={() => setAvailability('HORS_LIGNE')}>{t('Passer hors ligne')}</Button>
            ) : (
              <Button size="lg" disabled={!approved} onClick={() => setAvailability('EN_LIGNE', (document.getElementById('veh') as HTMLSelectElement | null)?.value ?? vehicles[0]?.id)}>{t('Passer en ligne')}</Button>
            )}
          </div>
        )}
      </Card>
      {p.liveLocation && <LiveLocationCard live={p.liveLocation} availability={p.availability} gps={gps} onChanged={() => void me.reload()} />}
      <Alert>{error}</Alert>

      {offers.data && offers.data.length > 0 && (
        <div className="my-6 grid gap-4 md:grid-cols-2">
          {offers.data.map((o) => <OfferCard key={o.offerId} offer={o} busy={busy === o.offerId} onAccept={(price) => respond(o, true, price)} onReject={() => respond(o, false)} />)}
        </div>
      )}

      <Tabs tabs={[['missions', t('Missions en cours')], ['historique', t('Historique')], ['revenus', t('Revenus')], ['avis', t('Avis')]]} value={tab} onChange={setTab} />
      <div className="mt-6">
        {tab === 'missions' && <MissionList data={active.data} empty={p.availability === 'EN_LIGNE' ? t('En attente de missions…') : t('Aucune mission en cours')} />}
        {tab === 'historique' && <History />}
        {tab === 'revenus' && <Earnings />}
        {tab === 'avis' && <Reviews />}
      </div>
    </div>
  );
}

function MissionList({ data, empty }: { data: Mission[] | null; empty: string }) {
  useLang();
  if (!data) return <Spinner />;
  if (!data.length) return <Empty>{empty}</Empty>;
  return (
    <div className="space-y-2">
      {data.map((m) => (
        <Link key={m.id} href={`/pro/missions/${m.id}`}>
          <Card className="mb-2 flex items-center justify-between p-4 hover:bg-slate-50">
            <div>
              <div className="font-semibold">{CATEGORY_ICONS[m.category]} {tServer(m.service.name)} <span className="text-xs font-normal text-slate-500">{m.reference}</span></div>
              <div className="text-sm text-slate-600">{m.address}</div>
              <div className="text-xs text-slate-500">{m.vehicle.brand} {m.vehicle.model} · {dateTime(m.createdAt)}</div>
            </div>
            <div className="text-right">
              <StatusBadge status={m.status} />
              {(m.intervention?.finalPriceCents ?? agreedOf(m)) != null && <div className="mt-1 text-sm font-semibold">{eur(m.intervention?.finalPriceCents ?? agreedOf(m), m.currency)}{m.intervention?.finalPriceCents != null && <span className="text-xs font-normal text-slate-500">{' '}{t('encaissé')}</span>}</div>}
            </div>
          </Card>
        </Link>
      ))}
    </div>
  );
}

function History() {
  useLang();
  const { data } = useApi<Mission[]>('/providers/missions?scope=history');
  return <MissionList data={data} empty={t('Aucune mission passée')} />;
}

function Earnings() {
  useLang();
  const e = useApi<{ missions: number; activeMissions: number; completedMissions: number; cashCollectedCents: number; averagePriceCents: number; platformFeesCents: number; rating: { avg: number; count: number } }>('/providers/earnings');
  const done = useApi<Mission[]>('/providers/missions?scope=history');
  if (!e.data) return <Spinner />;
  const d = e.data;
  const rows = (done.data ?? []).filter((m) => m.intervention?.finalPriceCents != null);
  return (
    <div className="space-y-6">
      <Alert tone="green">{t('Aucune commission : vous encaissez 100 % du prix, directement auprès du client, en espèces.')}</Alert>
      <div className="text-sm text-slate-500">{t('30 derniers jours')}</div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t('Missions réalisées')} value={d.completedMissions} hint={t('{missions} reçues', { missions: d.missions })} />
        <Stat label={t('Encaissé (espèces)')} value={eur(d.cashCollectedCents, rows[0]?.currency)} hint={t('Montants déclarés à la clôture')} />
        <Stat label={t('Prix moyen')} value={eur(d.averagePriceCents, rows[0]?.currency)} />
        <Stat label={t('Frais plateforme')} value={eur(d.platformFeesCents, rows[0]?.currency)} hint={t('Gratuit pendant le lancement')} />
      </div>
      <Table head={['Date', 'Mission', t('Prix convenu'), t('Encaissé')]} rows={rows.map((m) => [dateTime(m.intervention?.completedAt ?? m.createdAt), `${tServer(m.service.name)} · ${m.reference}`, eur(agreedOf(m), m.currency), <strong key="c">{eur(m.intervention!.finalPriceCents, m.currency)}</strong>])} empty={t('Aucune mission encaissée')} />
    </div>
  );
}

function Reviews() {
  useLang();
  const { data } = useApi<Array<{ id: string; overall: number; punctuality: number; professionalism: number; quality: number; communication: number; comment?: string; createdAt: string }>>('/providers/reviews');
  if (!data) return <Spinner />;
  if (!data.length) return <Empty>{t('Aucun avis pour le moment')}</Empty>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {data.map((r) => (
        <Card key={r.id} className="space-y-1">
          <div className="flex items-center justify-between"><Stars value={Math.round(r.overall)} /><span className="text-xs text-slate-500">{dateTime(r.createdAt)}</span></div>
          <div className="text-xs text-slate-500">{t('Ponctualité {punctuality} · Professionnalisme {professionalism} · Qualité {quality} · Communication {communication}', { punctuality: r.punctuality, professionalism: r.professionalism, quality: r.quality, communication: r.communication })}</div>
          {r.comment && <p className="text-sm">{r.comment}</p>}
        </Card>
      ))}
    </div>
  );
}

const RADII = [5, 10, 20, 30, 50, 80, 100, 150];

/** Réception des demandes autour de la position GPS en direct, en plus des zones d'intervention. */
function LiveLocationCard({ live, availability, gps, onChanged }: { live: LiveLocation; availability: string; gps: { at: number | null; error: string | null }; onChanged: () => void }) {
  useLang();
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Réglage affiché immédiatement (mise à jour optimiste), rétabli en cas d'erreur
  const [local, setLocal] = useState({ enabled: live.enabled, radiusKm: live.radiusKm });
  useEffect(() => setLocal({ enabled: live.enabled, radiusKm: live.radiusKm }), [live.enabled, live.radiusKm]);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  const save = async (body: { enabled?: boolean; radiusKm?: number }) => {
    const previous = local;
    setLocal({ ...local, ...body });
    setSaving(true);
    setErr(null);
    try {
      await api('/providers/live-location', { method: 'PATCH', body });
      onChanged();
    } catch (e) {
      setLocal(previous);
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const lastAt = Math.max(gps.at ?? 0, live.source === 'GPS' && live.lastLocationAt ? new Date(live.lastLocationAt).getTime() : 0);
  const fresh = lastAt > 0 && Date.now() - lastAt <= live.maxAgeSec * 1000;
  const ago = lastAt ? Math.max(0, Math.round((Date.now() - lastAt) / 60_000)) : null;
  let status: { tone: 'green' | 'amber' | 'slate'; text: string };
  if (!local.enabled) status = { tone: 'slate', text: t('Désactivé : vous recevez uniquement les demandes situées dans vos zones d’intervention.') };
  else if (availability === 'HORS_LIGNE') status = { tone: 'slate', text: t('S’appliquera dès que vous passerez en ligne (votre position est partagée uniquement quand vous êtes en ligne).') };
  else if (gps.error && !fresh) status = { tone: 'amber', text: t('{error} En attendant, seules vos zones d’intervention comptent.', { error: gps.error }) };
  else if (fresh && availability === 'OCCUPE') status = { tone: 'green', text: t('Position GPS active — votre client suit votre arrivée (mise à jour {v}).', { v: ago ? t('il y a {ago} min', { ago }) : t('à l’instant') }) };
  else if (fresh) status = { tone: 'green', text: t('Position GPS active — vous recevez les demandes à moins de {radiusKm} km de vous (mise à jour {v}).', { radiusKm: local.radiusKm, v: ago ? t('il y a {ago} min', { ago }) : t('à l’instant') }) };
  else status = { tone: 'amber', text: t('En attente de votre position GPS… Autorisez la localisation. En attendant, seules vos zones d’intervention comptent.') };
  const radii = RADII.includes(local.radiusKm) ? RADII : [...RADII, local.radiusKm].sort((a, b) => a - b);
  return (
    <Card className="mb-6 space-y-3" data-testid="live-location">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-3 font-semibold">
          <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={local.enabled} disabled={saving} onChange={(e) => void save({ enabled: e.target.checked })} />
          {t('📡 Recevoir les demandes autour de ma position actuelle')}
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          {t('Jusqu’à')}
          <select aria-label={t('Distance maximale')} className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm" value={local.radiusKm} disabled={saving || !local.enabled} onChange={(e) => void save({ radiusKm: Number(e.target.value) })}>
            {radii.map((r) => <option key={r} value={r}>{r} km</option>)}
          </select>
        </label>
      </div>
      <div className={`flex items-start gap-2 text-sm ${status.tone === 'green' ? 'text-emerald-700' : status.tone === 'amber' ? 'text-amber-700' : 'text-slate-500'}`}>
        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${status.tone === 'green' ? 'animate-pulse bg-emerald-500' : status.tone === 'amber' ? 'bg-amber-500' : 'bg-slate-400'}`} />
        <span>{status.text}</span>
      </div>
      <p className="text-xs text-slate-500">{t('Vos zones d’intervention restent prises en compte. Sur autoroute, seules les zones autorisées comptent. Les clients ne voient qu’une position approximative avant d’avoir accepté une mission avec vous.')}</p>
      <Alert>{err}</Alert>
    </Card>
  );
}
