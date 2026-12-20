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

interface Me { id: string; documentsRequired?: boolean; kind: string; verificationStatus: string; availability: string; blockers: string[]; missingDocuments: string[]; serviceDocumentGaps: Array<{ name: string; missing: string[] }>; ratingAvg: number; ratingCount: number; activeVehicleId?: string; ownedVehicles: Array<{ id: string; plate: string; type: string }>; companyVehicles: Array<{ id: string; plate: string; type: string }>; company?: { legalName: string } }
interface Mission { id: string; reference: string; currency?: string; status: string; category: string; address: string; createdAt: string; service: { name: string }; vehicle: { brand: string; model: string }; quotes: Array<{ totalTtcCents: number; status: string }>; intervention?: { finalPriceCents: number | null; completedAt: string | null } | null }
const agreedOf = (m: Mission) => m.quotes.find((q) => q.status === 'ACCEPTED')?.totalTtcCents ?? null;

export default function ProPage() {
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
        if ('Notification' in window && Notification.permission === 'granted') new Notification('Nouvelle mission', { body: o.service.name });
      },
      'offer:expired': (p: { offerId: string }) => offers.setData((d) => d?.filter((x) => x.offerId !== p.offerId) ?? null),
      'mission:assigned': () => refresh(),
      'request:status': () => { void active.reload(); void me.reload(); },
    },
    { onResync: refresh },
  );

  // Position périodique tant que le professionnel est en ligne (matching)
  // + signal de présence chaque minute (sur ordinateur la position change rarement : sans ce signal,
  // le pro serait mis hors ligne au bout de 15 min et n'apparaîtrait plus « disponible » aux clients)
  useEffect(() => {
    if (me.data?.availability !== 'EN_LIGNE') return;
    // Sans GPS (ordinateur, localisation refusée) : simple signal de présence
    if (!navigator.geolocation) {
      const beat = setInterval(() => void api('/providers/heartbeat', { body: {} }).catch(() => undefined), 60_000);
      return () => clearInterval(beat);
    }
    let last: { lat: number; lng: number } | null = null;
    const send = (lat: number, lng: number) => {
      last = { lat, lng };
      void api('/providers/location', { body: { lat, lng } }).catch(() => undefined);
    };
    const id = navigator.geolocation.watchPosition((p) => send(p.coords.latitude, p.coords.longitude), undefined, { enableHighAccuracy: true, maximumAge: 30_000 });
    const beat = setInterval(() => {
      navigator.geolocation.getCurrentPosition(
        (p) => send(p.coords.latitude, p.coords.longitude),
        () => { if (last) send(last.lat, last.lng); else void api('/providers/heartbeat', { body: {} }).catch(() => undefined); },
        { maximumAge: 60_000, timeout: 15_000 },
      );
    }, 60_000);
    return () => { navigator.geolocation.clearWatch(id); clearInterval(beat); };
  }, [me.data?.availability]);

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

  if (!me.data) return me.error ? <div className="p-10 text-center">{me.error.message} — <Link className="text-brand-700 underline" href="/pro/inscription">créer mon profil professionnel</Link></div> : <Spinner />;
  const p = me.data;
  const vehicles = [...p.ownedVehicles, ...p.companyVehicles];
  const approved = p.verificationStatus === 'APPROUVE';

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audio} src="data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=" preload="auto" />
      <PageHeader
        title="Espace professionnel"
        subtitle={<>Statut du dossier : <Badge tone={approved ? 'green' : 'amber'}>{VERIFICATION[p.verificationStatus]}</Badge>{p.company && <> · {p.company.legalName}</>}</>}
        actions={<LinkButton href="/pro/onboarding" variant="secondary">Mon dossier</LinkButton>}
      />

      {!approved && <Alert tone="amber">Votre dossier doit être validé avant de recevoir des missions. <Link href="/pro/onboarding" className="underline">Compléter mon dossier</Link></Alert>}
      {approved && p.blockers.length > 0 && <Alert tone="amber">Vous ne pouvez pas passer en ligne : {p.blockers.map(blockerLabel).join(' · ')}</Alert>}
      {p.serviceDocumentGaps?.length > 0 && (
        <Alert tone={p.documentsRequired ? 'amber' : 'blue'}>
          {p.documentsRequired
            ? <>⚠️ Vous n’apparaissez pas comme disponible pour : {p.serviceDocumentGaps.map((g) => `${g.name} (${g.missing.map((d) => DOC_TYPES[d] ?? d).join(', ')})`).join(' · ')}. Ce justificatif est exigé par la réglementation pour ce service.</>
            : <>📄 Rappel : certificat à ajouter pour {p.serviceDocumentGaps.map((g) => `${g.name} (${g.missing.map((d) => DOC_TYPES[d] ?? d).join(', ')})`).join(' · ')}. Vous restez visible et recevez ces demandes, mais il pourra devenir obligatoire.</>}{' '}
          <Link href="/pro/onboarding" className="font-semibold underline">Ajouter le justificatif</Link>
        </Alert>
      )}
      {p.missingDocuments?.length > 0 && (
        <Alert tone="blue">
          📄 Rappel : pensez à ajouter vos justificatifs ({p.missingDocuments.map((d) => DOC_TYPES[d] ?? d).join(', ')}). Ils rassurent les clients et accélèrent la validation de votre dossier.{' '}
          <Link href="/pro/onboarding" className="font-semibold underline">Ajouter mes justificatifs</Link>
        </Alert>
      )}

      <Card className="my-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`h-4 w-4 rounded-full ${p.availability === 'EN_LIGNE' ? 'bg-emerald-500' : p.availability === 'OCCUPE' ? 'bg-amber-500' : 'bg-slate-400'}`} />
          <div>
            <div className="text-lg font-bold">{p.availability === 'EN_LIGNE' ? 'En ligne — vous recevez des missions' : p.availability === 'OCCUPE' ? 'Occupé — mission en cours' : 'Hors ligne'}</div>
            <div className="text-sm text-slate-500">★ {p.ratingCount ? p.ratingAvg.toFixed(1) : '—'} ({p.ratingCount} avis)</div>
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
              <Button variant="secondary" size="lg" onClick={() => setAvailability('HORS_LIGNE')}>Passer hors ligne</Button>
            ) : (
              <Button size="lg" disabled={!approved} onClick={() => setAvailability('EN_LIGNE', (document.getElementById('veh') as HTMLSelectElement | null)?.value ?? vehicles[0]?.id)}>Passer en ligne</Button>
            )}
          </div>
        )}
      </Card>
      <Alert>{error}</Alert>

      {offers.data && offers.data.length > 0 && (
        <div className="my-6 grid gap-4 md:grid-cols-2">
          {offers.data.map((o) => <OfferCard key={o.offerId} offer={o} busy={busy === o.offerId} onAccept={(price) => respond(o, true, price)} onReject={() => respond(o, false)} />)}
        </div>
      )}

      <Tabs tabs={[['missions', 'Missions en cours'], ['historique', 'Historique'], ['revenus', 'Revenus'], ['avis', 'Avis']]} value={tab} onChange={setTab} />
      <div className="mt-6">
        {tab === 'missions' && <MissionList data={active.data} empty={p.availability === 'EN_LIGNE' ? 'En attente de missions…' : 'Aucune mission en cours'} />}
        {tab === 'historique' && <History />}
        {tab === 'revenus' && <Earnings />}
        {tab === 'avis' && <Reviews />}
      </div>
    </div>
  );
}

function MissionList({ data, empty }: { data: Mission[] | null; empty: string }) {
  if (!data) return <Spinner />;
  if (!data.length) return <Empty>{empty}</Empty>;
  return (
    <div className="space-y-2">
      {data.map((m) => (
        <Link key={m.id} href={`/pro/missions/${m.id}`}>
          <Card className="mb-2 flex items-center justify-between p-4 hover:bg-slate-50">
            <div>
              <div className="font-semibold">{CATEGORY_ICONS[m.category]} {m.service.name} <span className="text-xs font-normal text-slate-500">{m.reference}</span></div>
              <div className="text-sm text-slate-600">{m.address}</div>
              <div className="text-xs text-slate-500">{m.vehicle.brand} {m.vehicle.model} · {dateTime(m.createdAt)}</div>
            </div>
            <div className="text-right">
              <StatusBadge status={m.status} />
              {(m.intervention?.finalPriceCents ?? agreedOf(m)) != null && <div className="mt-1 text-sm font-semibold">{eur(m.intervention?.finalPriceCents ?? agreedOf(m), m.currency)}{m.intervention?.finalPriceCents != null && <span className="text-xs font-normal text-slate-500"> encaissé</span>}</div>}
            </div>
          </Card>
        </Link>
      ))}
    </div>
  );
}

function History() {
  const { data } = useApi<Mission[]>('/providers/missions?scope=history');
  return <MissionList data={data} empty="Aucune mission passée" />;
}

function Earnings() {
  const e = useApi<{ missions: number; activeMissions: number; completedMissions: number; cashCollectedCents: number; averagePriceCents: number; platformFeesCents: number; rating: { avg: number; count: number } }>('/providers/earnings');
  const done = useApi<Mission[]>('/providers/missions?scope=history');
  if (!e.data) return <Spinner />;
  const d = e.data;
  const rows = (done.data ?? []).filter((m) => m.intervention?.finalPriceCents != null);
  return (
    <div className="space-y-6">
      <Alert tone="green">Aucune commission : vous encaissez 100 % du prix, directement auprès du client, en espèces.</Alert>
      <div className="text-sm text-slate-500">30 derniers jours</div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Missions réalisées" value={d.completedMissions} hint={`${d.missions} reçues`} />
        <Stat label="Encaissé (espèces)" value={eur(d.cashCollectedCents, rows[0]?.currency)} hint="Montants déclarés à la clôture" />
        <Stat label="Prix moyen" value={eur(d.averagePriceCents, rows[0]?.currency)} />
        <Stat label="Frais plateforme" value={eur(d.platformFeesCents, rows[0]?.currency)} hint="Gratuit pendant le lancement" />
      </div>
      <Table head={['Date', 'Mission', 'Prix convenu', 'Encaissé']} rows={rows.map((m) => [dateTime(m.intervention?.completedAt ?? m.createdAt), `${m.service.name} · ${m.reference}`, eur(agreedOf(m), m.currency), <strong key="c">{eur(m.intervention!.finalPriceCents, m.currency)}</strong>])} empty="Aucune mission encaissée" />
    </div>
  );
}

function Reviews() {
  const { data } = useApi<Array<{ id: string; overall: number; punctuality: number; professionalism: number; quality: number; communication: number; comment?: string; createdAt: string }>>('/providers/reviews');
  if (!data) return <Spinner />;
  if (!data.length) return <Empty>Aucun avis pour le moment</Empty>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {data.map((r) => (
        <Card key={r.id} className="space-y-1">
          <div className="flex items-center justify-between"><Stars value={Math.round(r.overall)} /><span className="text-xs text-slate-500">{dateTime(r.createdAt)}</span></div>
          <div className="text-xs text-slate-500">Ponctualité {r.punctuality} · Professionnalisme {r.professionalism} · Qualité {r.quality} · Communication {r.communication}</div>
          {r.comment && <p className="text-sm">{r.comment}</p>}
        </Card>
      ))}
    </div>
  );
}
