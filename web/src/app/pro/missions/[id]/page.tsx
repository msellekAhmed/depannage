'use client';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Chat } from '@/components/Chat';
import { DynamicMap } from '@/components/DynamicMap';
import { Guard } from '@/components/Guard';
import { PriceBreakdown } from '@/components/PriceBreakdown';
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, Spinner, StatusBadge, Textarea } from '@/components/ui';
import { api, ApiError, API_URL, session } from '@/lib/api';
import { eur, minutes } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { CATEGORY_ICONS, GEARBOX, INCIDENTS, LOCATION_TYPES, MOTORISATIONS, VEHICLE_TYPES } from '@/lib/labels';
import { useRealtime } from '@/lib/realtime';
import { t, useLang, tServer } from '@/lib/i18n';

interface Quote { id: string; version: number; status: string; priceType: string; reason?: string; subtotalHtCents: number; vatCents: number; totalTtcCents: number; items: Array<{ label: string; totalHtCents: number; kind: string }> }
interface Detail { currency?: string;
  id: string; reference: string; status: string; category: string; lat: number; lng: number; address: string; addressComplement?: string; accessNotes?: string; locationType: string; vehicleAccessible: boolean;
  destAddress?: string; destLat?: number; destLng?: number; description?: string; dangerReported: boolean; diagnosticAnswers?: Record<string, unknown>;
  service: { name: string; code: string; requiresDestination: boolean }; vehicle: { brand: string; model: string; plate?: string; type: string; motorisation: string; gearbox?: string; comments?: string };
  photos: Array<{ id: string }>; quotes: Quote[]; tracking: null | { etaSeconds?: number };
  payment: { method: 'CASH'; agreedPriceCents: number | null; finalPriceCents: number | null };
}

const ACTIVE = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'];

export default function MissionPage() {
  useLang();
  return (
    <Guard roles={['PROVIDER']}>
      <Mission />
    </Guard>
  );
}

function Mission() {
  useLang();
  const { id } = useParams<{ id: string }>();
  const d = useApi<Detail>(`/requests/${id}`);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [contact, setContact] = useState<{ name: string; phone: string } | null>(null);
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [eta, setEta] = useState<number | null>(null);

  const reload = useCallback(() => void d.reload(), [d]);
  useRealtime({ 'request:status': (p: { requestId: string }) => p.requestId === id && reload() }, { requestId: id, onResync: reload });

  const status = d.data?.status;
  // Partage de position pendant la mission (CLI-006) — limité dans le temps à la mission active (REG-043)
  useEffect(() => {
    if (!status || !ACTIVE.includes(status) || !navigator.geolocation) return;
    const finite = (x: number | null) => (x != null && Number.isFinite(x) ? x : undefined);
    const send = (p: GeolocationPosition) => {
      const pt = { lat: p.coords.latitude, lng: p.coords.longitude };
      setGps(pt);
      api<{ etaSeconds?: number }>(`/interventions/${id}/location`, { body: { ...pt, heading: finite(p.coords.heading), speed: finite(p.coords.speed) } })
        .then((r) => r?.etaSeconds != null && setEta(r.etaSeconds))
        .catch(() => undefined);
    };
    const onError = () => setError(t('Activez la localisation pour que le client puisse suivre votre arrivée.'));
    const w = navigator.geolocation.watchPosition(send, onError, { enableHighAccuracy: true, maximumAge: 5_000 });
    // À l'arrêt, le GPS n'émet plus : position renvoyée toutes les 30 s pour que le client la sache à jour
    const beat = setInterval(() => navigator.geolocation.getCurrentPosition(send, () => undefined, { maximumAge: 30_000, timeout: 15_000 }), 30_000);
    return () => { navigator.geolocation.clearWatch(w); clearInterval(beat); };
  }, [status, id]);

  const act = async (path: string, body: unknown = {}) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/interventions/${id}/${path}`, { body });
      reload();
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  if (!d.data) return d.error ? <div className="p-10 text-center text-red-600">{d.error.message}</div> : <Spinner />;
  const r = d.data;
  const current = [...r.quotes].reverse().find((q) => q.status === 'ACCEPTED');
  const proposed = r.quotes.find((q) => q.status === 'PROPOSED');
  const isActive = ACTIVE.includes(r.status);
  const nav = `https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`;

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-[1fr,380px]">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm text-slate-500">{t('Mission {reference}', { reference: r.reference })}</div>
            <h1 className="text-2xl font-bold">{CATEGORY_ICONS[r.category]} {tServer(r.service.name)}</h1>
          </div>
          <StatusBadge status={r.status} />
        </div>
        {r.dangerReported && <Alert tone="amber">{t('⚠️ Le client a signalé une situation dangereuse. Respectez les consignes de sécurité ; signalez tout danger immédiat.')}</Alert>}

        <Card className="space-y-3">
          <div className="text-lg font-semibold">{t('Étape suivante')}</div>
          <div className="flex flex-wrap gap-2">
            {r.status === 'ACCEPTED' && <Button size="lg" busy={busy} onClick={() => act('departure')}>{t('🚚 Je pars vers le client')}</Button>}
            {r.status === 'EN_ROUTE' && <Button size="lg" busy={busy} onClick={() => act('arrival')}>{t('📍 Je suis arrivé')}</Button>}
            {r.status === 'ARRIVED' && <Button size="lg" busy={busy} onClick={() => act('diagnosis')}>{t('🔍 Commencer le diagnostic')}</Button>}
            {['DIAGNOSIS', 'APPROVED'].includes(r.status) && <Button size="lg" busy={busy} onClick={() => act('start', {})}>{t('🔧 Démarrer l’intervention ({v})', { v: current ? eur(current.totalTtcCents, r.currency) : '—' })}</Button>}
            {['ARRIVED', 'DIAGNOSIS', 'IN_PROGRESS'].includes(r.status) && <Button size="lg" variant="secondary" onClick={() => setQuoteOpen(true)}>{t('📝 Nouveau devis')}</Button>}
            {r.status === 'AWAITING_APPROVAL' && <Alert tone="amber">{t('Devis v{version} ({v}) en attente d’accord du client. N’effectuez aucun travail supplémentaire avant acceptation.', { version: proposed?.version, v: proposed && eur(proposed.totalTtcCents, r.currency) })}</Alert>}
            {r.status === 'IN_PROGRESS' && <Button size="lg" variant="accent" onClick={() => setCompleteOpen(true)}>{t('✅ Terminer l’intervention')}</Button>}
            {!isActive && <div className="text-sm text-slate-600">{t('Mission clôturée.')}</div>}
          </div>
          {r.status === 'EN_ROUTE' && eta != null && <div className="text-sm text-slate-600">{t('Arrivée estimée transmise au client : {v}', { v: minutes(eta) })}</div>}
          {isActive && <a href={nav} target="_blank" rel="noreferrer" className="inline-block text-sm text-brand-700 underline">{t('Ouvrir la navigation GPS')}</a>}
        </Card>

        <DynamicMap
          center={[r.lat, r.lng]}
          zoom={14}
          className="h-80"
          markers={[
            { id: 'c', lat: r.lat, lng: r.lng, icon: 'car', label: r.address },
            ...(gps ? [{ id: 'me', lat: gps.lat, lng: gps.lng, icon: 'truck' as const, label: t('Moi') }] : []),
            ...(r.destLat && r.destLng ? [{ id: 'd', lat: r.destLat, lng: r.destLng, icon: 'dest' as const, label: r.destAddress }] : []),
          ]}
        />

        <Alert>{error}</Alert>

        <Card className="space-y-2 text-sm">
          <div className="font-semibold">{t('Intervention')}</div>
          <div>📍 <strong>{r.address}</strong> {r.addressComplement && `— ${r.addressComplement}`} <span className="text-slate-500">({LOCATION_TYPES[r.locationType]})</span></div>
          {r.accessNotes && <div>🔑 {r.accessNotes}</div>}
          {!r.vehicleAccessible && <Badge tone="amber">{t('Véhicule difficilement accessible')}</Badge>}
          {r.destAddress && <div>{t('🏁 Destination : {destAddress}', { destAddress: r.destAddress })}</div>}
          <div>🚗 {r.vehicle.brand} {r.vehicle.model} {r.vehicle.plate} · {VEHICLE_TYPES[r.vehicle.type]} · {MOTORISATIONS[r.vehicle.motorisation]} {r.vehicle.gearbox && `· ${GEARBOX[r.vehicle.gearbox]}`}</div>
          {r.description && <div className="rounded-lg bg-slate-50 p-2">{r.description}</div>}
          {r.diagnosticAnswers && Object.keys(r.diagnosticAnswers).length > 0 && (
            <div className="text-xs text-slate-600">{Object.entries(r.diagnosticAnswers).map(([k, v]) => `${k.replace(/_/g, ' ')} : ${v === true ? 'oui' : v === false ? 'non' : String(v)}`).join(' · ')}</div>
          )}
          {r.photos.length > 0 && <Photos ids={r.photos.map((p) => p.id)} />}
        </Card>

        {current && (
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">{t('Prix convenu avec le client')}{' '}<Badge>v{current.version}</Badge></div>
              <Badge tone="green">{t('💶 Espèces · 0 % commission')}</Badge>
            </div>
            <div className="font-display text-3xl font-bold text-brand-900">{eur(r.payment.finalPriceCents ?? current.totalTtcCents, r.currency)} <span className="text-sm font-normal text-slate-500">{r.payment.finalPriceCents != null ? t('encaissé') : t('TTC à encaisser sur place')}</span></div>
            {current.items.length > 1 && <div className="mt-3"><PriceBreakdown quote={current} currency={r.currency} /></div>}
          </Card>
        )}
      </div>

      <aside className="space-y-4">
        {isActive && (
          <Card className="space-y-2">
            {contact ? (
              <a href={`tel:${contact.phone}`} className="inline-flex w-full justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white">{t('📞 Appeler {name} ({phone})', { name: contact.name, phone: contact.phone })}</a>
            ) : (
              <Button variant="secondary" className="w-full" onClick={async () => setContact(await api(`/requests/${id}/contact`))}>{t('📞 Appeler le client')}</Button>
            )}
            <Button variant="ghost" className="w-full text-red-600" onClick={() => setIncidentOpen(true)}>{t('⚠️ Signaler un problème')}</Button>
          </Card>
        )}
        <Card>
          <h2 className="mb-2 font-semibold">{t('Messages')}</h2>
          <Chat requestId={id} enabled={isActive || r.status === 'COMPLETED'} presets={['ON_MY_WAY', 'ARRIVING_SOON', 'CANNOT_FIND_VEHICLE']} />
        </Card>
      </aside>

      <QuoteModal currency={r.currency} open={quoteOpen} onClose={() => setQuoteOpen(false)} id={id} currentCents={current?.totalTtcCents ?? 0} onDone={reload} />
      <IncidentModal open={incidentOpen} onClose={() => setIncidentOpen(false)} id={id} onDone={reload} />
      <CompleteModal currency={r.currency} open={completeOpen} onClose={() => setCompleteOpen(false)} id={id} towing={r.service.requiresDestination} dest={r.destAddress} agreedCents={current?.totalTtcCents ?? null} onDone={reload} />
    </div>
  );
}

function Photos({ ids }: { ids: string[] }) {
  useLang();
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    Promise.all(ids.map((i) => fetch(`${API_URL}/files/${i}`, { headers: { authorization: `Bearer ${session.get()?.accessToken}` } }).then((r) => (r.ok ? r.blob() : null))))
      .then((bs) => alive && setUrls(bs.filter(Boolean).map((b) => URL.createObjectURL(b!))));
    return () => { alive = false; };
  }, [ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex flex-wrap gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {urls.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt={t('Photo client')} className="h-24 w-24 rounded-lg object-cover" /></a>)}
    </div>
  );
}

const KINDS = { SERVICE: 'Main-d’œuvre', PARTS: 'Pièce', EXTRA: 'Supplément', DISTANCE: 'Kilomètres', TRAVEL: 'Déplacement' };

function QuoteModal({ open, onClose, id, currentCents, onDone, currency }: { open: boolean; onClose: () => void; id: string; currentCents: number; onDone: () => void; currency?: string }) {
  useLang();
  const [reason, setReason] = useState('');
  const [priceType, setPriceType] = useState('FIXED');
  const [items, setItems] = useState([{ kind: 'PARTS', label: '', quantity: 1, unit: '' }]);
  const [error, setError] = useState<string | null>(null);
  const extra = items.reduce((s, i) => s + Math.round(Number(i.unit.replace(',', '.') || 0) * 100) * i.quantity, 0);
  const submit = async () => {
    setError(null);
    try {
      await api(`/interventions/${id}/quotes`, { body: { reason, priceType, items: items.map((i) => ({ kind: i.kind, label: i.label, quantity: i.quantity, unitPriceCents: Math.round(Number(i.unit.replace(',', '.')) * 100) })) } });
      onClose();
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={t('Proposer un nouveau devis')}>
      <div className="space-y-3">
        <Alert tone="blue">{t('Les lignes ajoutées (montants TTC) s’ajoutent au prix convenu. Le client doit accepter avant toute réalisation.')}</Alert>
        <Field label={t('Justification (obligatoire)')}><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('Ex. : batterie hors d’usage, remplacement nécessaire')} /></Field>
        <Field label={t('Type de prix')}><Select value={priceType} options={{ FIXED: t('Prix ferme'), ESTIMATE: t('Prix estimatif') }} onChange={(e) => setPriceType(e.target.value)} /></Field>
        {items.map((it, k) => (
          <div key={k} className="grid grid-cols-[110px,1fr,60px,90px,auto] items-end gap-2">
            <Select value={it.kind} options={Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, t(v)]))} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, kind: e.target.value } : x)))} />
            <Input placeholder={t('Libellé')} value={it.label} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)))} />
            <Input type="number" min={1} value={it.quantity} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, quantity: Number(e.target.value) || 1 } : x)))} />
            <Input placeholder={t('PU TTC')} inputMode="decimal" value={it.unit} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, unit: e.target.value } : x)))} />
            <button onClick={() => setItems(items.filter((_, j) => j !== k))} className="p-2 text-slate-400" aria-label={t('Supprimer la ligne')}>✕</button>
          </div>
        ))}
        <Button size="sm" variant="ghost" onClick={() => setItems([...items, { kind: 'SERVICE', label: '', quantity: 1, unit: '' }])}>{t('+ Ajouter une ligne')}</Button>
        <div className="text-right text-sm">{t('Supplément :')}{' '}<strong>{eur(extra, currency)}{' '}{t('TTC')}</strong>{' '}{t('· Nouveau total à encaisser :')}{' '}<strong>{eur(currentCents + extra, currency)}</strong></div>
        <Alert>{error}</Alert>
        <Button className="w-full" onClick={submit} disabled={reason.length < 5 || !items.length || items.some((i) => i.label.length < 2 || !i.unit)}>{t('Envoyer au client')}</Button>
      </div>
    </Modal>
  );
}

function IncidentModal({ open, onClose, id, onDone }: { open: boolean; onClose: () => void; id: string; onDone: () => void }) {
  useLang();
  const [type, setType] = useState('CUSTOMER_ABSENT');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    try {
      await api(`/interventions/${id}/incidents`, { body: { type, note: note || undefined } });
      onClose();
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={t('Signaler un problème')}>
      <div className="space-y-3">
        <Select value={type} options={INCIDENTS} onChange={(e) => setType(e.target.value)} />
        {type === 'DANGEROUS_SITUATION' && <Alert tone="amber">{t('L’intervention sera suspendue jusqu’à validation par le support.')}</Alert>}
        {['CUSTOMER_ABSENT', 'VEHICLE_NOT_FOUND', 'INTERVENTION_IMPOSSIBLE'].includes(type) && <Alert tone="blue">{t('La mission pourra être clôturée en échec et examinée par le support (frais de déplacement éventuels).')}</Alert>}
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Précisions')} />
        <Alert>{error}</Alert>
        <Button variant="danger" className="w-full" onClick={submit}>{t('Envoyer le signalement')}</Button>
      </div>
    </Modal>
  );
}

function CompleteModal({ open, onClose, id, towing, dest, agreedCents, onDone, currency }: { open: boolean; onClose: () => void; id: string; towing: boolean; dest?: string; agreedCents: number | null; onDone: () => void; currency?: string }) {
  useLang();
  const [note, setNote] = useState('');
  const [cash, setCash] = useState(agreedCents != null ? (agreedCents / 100).toFixed(2).replace('.', ',') : '');
  const cashCents = Math.round(parseFloat(cash.replace(',', '.')) * 100);
  const cashInvalid = !Number.isFinite(cashCents) || cashCents < 0 || (agreedCents != null && cashCents > agreedCents);
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) {
      const form = new FormData();
      form.append('file', f);
      try {
        const r = await api<{ id: string }>('/interventions/proof-photos', { form });
        setPhotos((p) => [...p, r.id]);
      } catch (e) {
        setError((e as Error).message);
      }
    }
  };
  const submit = async () => {
    setBusy(true);
    setError(null);
    const pos = await new Promise<GeolocationPosition | null>((res) => (navigator.geolocation ? navigator.geolocation.getCurrentPosition(res, () => res(null), { timeout: 5000 }) : res(null)));
    try {
      await api(`/interventions/${id}/complete`, {
        body: { note: note || undefined, finalPriceCents: cashCents, ...(towing ? { delivery: { photoIds: photos, address: dest, lat: pos?.coords.latitude, lng: pos?.coords.longitude, note: note || undefined } } : {}) },
      });
      onClose();
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={t('Clôturer l’intervention')}>
      <div className="space-y-3">
        <Field label={t('Montant encaissé en espèces (TTC)')} hint={agreedCents != null ? t('Prix convenu : {v} — vous pouvez encaisser moins, jamais plus.', { v: eur(agreedCents, currency) }) : undefined} error={agreedCents != null && cashCents > agreedCents ? t('Supérieur au prix convenu : proposez d’abord un nouveau devis au client.') : null}>
          <Input inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} />
        </Field>
        {towing && (
          <div className="space-y-2 rounded-xl bg-slate-50 p-3">
            <div className="text-sm font-semibold">{t('Preuve de livraison {v}', { v: dest && `— ${dest}` })}</div>
            <input type="file" accept="image/*" capture="environment" multiple onChange={(e) => upload(e.target.files)} />
            <div className="text-xs text-slate-500">{t('{n} photo(s) jointe(s)', { n: photos.length })}</div>
          </div>
        )}
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Compte rendu (facultatif)')} />
        <Alert>{error}</Alert>
        <Button variant="accent" className="w-full" size="lg" busy={busy} disabled={cashInvalid} onClick={submit}>{t('Clôturer — {v} encaissés', { v: Number.isFinite(cashCents) ? eur(cashCents, currency) : '—' })}</Button>
      </div>
    </Modal>
  );
}
