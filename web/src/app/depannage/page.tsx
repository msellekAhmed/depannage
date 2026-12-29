'use client';
import clsx from 'clsx';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { AddressSearch, Place } from '@/components/AddressSearch';
import { CountrySelect } from '@/components/CountrySelect';
import { setCountry, useCountry } from '@/lib/country';
import { DynamicMap } from '@/components/DynamicMap';
import { CodeSent, OtpForm } from '@/components/OtpForm';
import { CountryNotice } from '@/components/CountryNotice';
import { MapProvider, priceRange, ProviderPicker } from '@/components/ProviderPicker';
import { EstimateCard, Estimate } from '@/components/Estimate';
import { Alert, Badge, Button, Card, Field, Input, Select, Spinner, Textarea } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { eur, km, minutes } from '@/lib/format';
import { useApi, useGeolocation } from '@/lib/hooks';
import { CATEGORY_ICONS, GEARBOX, LOCATION_TYPES, MOTORISATIONS, VEHICLE_TYPES } from '@/lib/labels';

interface Vehicle { id: string; type: string; brand: string; model: string; plate?: string; motorisation: string; gearbox?: string }
interface Question { id: string; label: string; type: 'boolean' | 'choice'; choices?: string[] }
interface Category { code: string; label: string; questions: Question[] }
interface Option { service: { id: string; code: string; name: string; description: string; requiresDestination: boolean }; suggested: boolean; available: boolean; availableProviders: number; coveringProviders: number; bestEtaSeconds: number | null; estimate: Estimate | null; needsDestination: boolean }

const STEPS = ['Localisation', 'Véhicule', 'Panne', 'Description', 'Prestation', 'Dépanneur', 'Confirmation'];
const DEFAULT_CENTER: [number, number] = [48.8566, 2.3522];

export default function OrderPage() {
  const { user, ready, setSession } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Étape 1 — localisation
  const geo = useGeolocation();
  const [loc, setLoc] = useState({ lat: DEFAULT_CENTER[0], lng: DEFAULT_CENTER[1], address: '', city: '', postalCode: '', countryCode: '', complement: '', locationType: 'PUBLIC_ROAD', vehicleAccessible: true });
  const [located, setLocated] = useState(false);
  /** Région ou département choisi : trop vague pour envoyer un dépanneur, l'emplacement exact doit être précisé */
  const [approximate, setApproximate] = useState<string | null>(null);
  const { code: countryCode, countries, hint } = useCountry();
  // Carte centrée sur le pays choisi tant que la position n'est pas connue
  useEffect(() => {
    if (!located) setLoc((l) => ({ ...l, lat: hint.center[0], lng: hint.center[1] }));
  }, [countryCode]); // eslint-disable-line react-hooks/exhaustive-deps
  const [danger, setDanger] = useState(false);
  // Étape 2 — véhicule
  const vehicles = useApi<Vehicle[]>(user ? '/customers/vehicles' : null, [user?.id]);
  const [vehicleId, setVehicleId] = useState('');
  const [newVehicle, setNewVehicle] = useState({ type: 'CITY_CAR', brand: '', model: '', plate: '', motorisation: 'PETROL', gearbox: 'MANUAL' });
  // Étape 3 — panne
  const categories = useApi<Category[]>('/catalog/categories');
  const [category, setCategory] = useState('');
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  // Étape 4 — description
  const [description, setDescription] = useState('');
  const [accessNotes, setAccessNotes] = useState('');
  const [photos, setPhotos] = useState<Array<{ id: string; preview: string }>>([]);
  // Étape 5 — prestation
  const [options, setOptions] = useState<{ route: { distanceMeters: number } | null; services: Option[] } | null>(null);
  const [serviceId, setServiceId] = useState('');
  const [dest, setDest] = useState<{ type: string; lat: number; lng: number; address: string } | null>(null);
  const [destType, setDestType] = useState('GARAGE');
  const [busy, setBusy] = useState(false);
  // Étape 6 — choix du dépanneur sur la carte
  const [providers, setProviders] = useState<MapProvider[] | null>(null);
  const [providerId, setProviderId] = useState<string | null>(null);

  useEffect(() => {
    if (geo.pos) {
      setLoc((l) => ({ ...l, lat: geo.pos!.lat, lng: geo.pos!.lng }));
      setLocated(true);
      setApproximate(null);
      void reverse(geo.pos.lat, geo.pos.lng);
    }
  }, [geo.pos]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (vehicles.data?.length && !vehicleId) setVehicleId(vehicles.data[0].id);
  }, [vehicles.data, vehicleId]);

  const reverse = async (lat: number, lng: number) => {
    const a = await api<Place | null>(`/geo/reverse?lat=${lat}&lng=${lng}`).catch(() => null);
    if (a) {
      setLoc((l) => ({ ...l, address: a.label, city: a.city ?? '', postalCode: a.postalCode ?? '', countryCode: a.countryCode ?? '' }));
      // Position dans un autre pays desservi : on bascule le pays (adresses, devise)
      if (a.countryCode && a.countryCode !== countryCode && countries.some((c) => c.code === a.countryCode)) setCountry(a.countryCode);
    }
  };
  const move = (lat: number, lng: number) => {
    setLoc((l) => ({ ...l, lat, lng }));
    setLocated(true);
    setApproximate(null);
    void reverse(lat, lng);
  };

  const location = useMemo(() => ({
    lat: loc.lat, lng: loc.lng, address: loc.address || `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`,
    city: loc.city || undefined, postalCode: /^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/.test(loc.postalCode) ? loc.postalCode : undefined,
    countryCode: loc.countryCode || countryCode,
    complement: loc.complement || undefined, locationType: loc.locationType, vehicleAccessible: loc.vehicleAccessible,
  }), [loc, countryCode]);

  const loadOptions = async (destination = dest) => {
    setBusy(true);
    setError(null);
    try {
      setOptions(await api('/requests/options', { body: { location, vehicleId, category, answers, ...(destination ? { destination } : {}) } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const selected = options?.services.find((o) => o.service.id === serviceId) ?? null;
  const chosen = providers?.find((p) => p.id === providerId) ?? null;

  const loadProviders = async () => {
    setBusy(true);
    setError(null);
    try {
      const m = await api<{ providers: MapProvider[] }>('/requests/providers-map', { body: { location, vehicleId, category, answers, serviceId, ...(dest ? { destination: dest } : {}) } });
      setProviders(m.providers);
      // Garde le choix s'il est toujours possible, sinon propose le premier disponible
      setProviderId((cur) => (cur && m.providers.some((p) => p.id === cur && p.selectable) ? cur : m.providers.find((p) => p.selectable)?.id ?? null));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const next = async () => {
    setError(null);
    if (step === 1 && !vehicleId) {
      // Création du véhicule à la volée
      try {
        const v = await api<Vehicle>('/customers/vehicles', { body: { ...newVehicle, plate: newVehicle.plate || undefined } });
        setVehicleId(v.id);
        await vehicles.reload();
      } catch (e) {
        return setError((e as Error).message);
      }
    }
    if (step === 3) await loadOptions();
    if (step === 4) await loadProviders();
    setStep((s) => s + 1);
  };

  const confirm = async () => {
    if (!selected?.estimate) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ id: string }>('/requests', {
        body: {
          location, vehicleId, category, answers, serviceId, description: description || undefined, accessNotes: accessNotes || undefined,
          dangerReported: danger, photoIds: photos.map((p) => p.id), displayedEstimateMaxCents: selected.estimate.maxCents, ...(dest ? { destination: dest } : {}),
          ...(providerId ? { providerId } : {}),
        },
      });
      router.push(`/demandes/${r.id}`);
    } catch (e) {
      const ae = e as ApiError;
      if (ae.code === 'PRICE_CHANGED') {
        setError('L’estimation a été mise à jour depuis son affichage. Merci de vérifier la nouvelle fourchette.');
        await loadOptions();
        await loadProviders();
        setStep(5);
      } else if (ae.code === 'PROVIDER_NOT_AVAILABLE') {
        setError('Ce dépanneur n’est plus disponible. Choisissez-en un autre sur la carte.');
        await loadProviders();
        setStep(5);
      } else if (ae.code === 'ACTIVE_REQUEST_EXISTS' && (ae.details as { requestId?: string })?.requestId) {
        router.push(`/demandes/${(ae.details as { requestId: string }).requestId}`);
      } else setError(ae.message);
    } finally {
      setBusy(false);
    }
  };

  const uploadPhoto = async (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files).slice(0, 5 - photos.length)) {
      const form = new FormData();
      form.append('file', f);
      try {
        const r = await api<{ id: string }>('/requests/photos', { form });
        setPhotos((p) => [...p, { id: r.id, preview: URL.createObjectURL(f) }]);
      } catch (e) {
        setError((e as Error).message);
      }
    }
  };

  if (!ready) return <Spinner />;
  if (!user) return <Identify onDone={setSession} />;

  const cat = categories.data?.find((c) => c.code === category);
  const canNext = [
    located && !approximate && !!loc.locationType,
    !!vehicleId || (!!newVehicle.brand && !!newVehicle.model),
    !!category,
    true,
    !!selected?.available && !!selected.estimate,
    !!selected?.estimate && !!chosen?.selectable,
  ][step];

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <ol className="mb-6 flex gap-1" aria-label="Étapes">
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1">
            <div className={clsx('h-1.5 rounded-full', i <= step ? 'bg-brand-600' : 'bg-slate-200')} />
            <div className={clsx('mt-1 hidden text-xs sm:block', i === step ? 'font-semibold text-brand-700' : 'text-slate-500')}>{s}</div>
          </li>
        ))}
      </ol>

      {danger && <Alert tone="amber">⚠️ Situation dangereuse : mettez-vous en sécurité derrière les glissières, gilet jaune et triangle si possible.</Alert>}

      <Card className="mt-4 space-y-5">
        {step === 0 && (
          <>
            <h1 className="text-xl font-bold">Où êtes-vous ?</h1>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={geo.locate}>📍 Utiliser ma position GPS</Button>
              <CountrySelect />
              <div className="min-w-[240px] flex-1"><AddressSearch near={located ? loc : null} onPick={(p) => { setLoc((l) => ({ ...l, lat: p.lat, lng: p.lng, address: p.label, city: p.city ?? '', postalCode: p.postalCode ?? '', countryCode: p.countryCode ?? countryCode })); setLocated(true); setApproximate(p.kind === 'region' || p.kind === 'department' ? p.main ?? p.label : null); }} /></div>
            </div>
            {geo.error && <Alert tone="amber">{geo.error}</Alert>}
            {approximate && <Alert tone="amber">« {approximate} » est trop large pour vous envoyer un dépanneur : saisissez l’adresse ou la ville exacte, utilisez votre position GPS, ou placez le repère sur l’emplacement du véhicule.</Alert>}
            <DynamicMap center={[loc.lat, loc.lng]} draggable onMove={move} className="h-80" />
            <p className="text-xs text-slate-500">Déplacez le repère ou touchez la carte pour corriger la position exacte du véhicule.</p>
            <Field label="Adresse"><Input value={loc.address} onChange={(e) => setLoc({ ...loc, address: e.target.value })} placeholder="Adresse ou point de repère" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Type d’emplacement"><Select value={loc.locationType} options={LOCATION_TYPES} onChange={(e) => setLoc({ ...loc, locationType: e.target.value })} /></Field>
              <Field label="Complément (étage, n° de place, repère…)"><Input value={loc.complement} onChange={(e) => setLoc({ ...loc, complement: e.target.value })} /></Field>
            </div>
            {loc.locationType === 'UNDERGROUND_PARKING' && <Alert tone="amber">Parking souterrain : indiquez la hauteur maximale si elle est affichée. Le remorquage peut nécessiter un véhicule adapté.</Alert>}
            {loc.locationType === 'HIGHWAY' && <Alert tone="amber">{(loc.countryCode || countryCode) === 'FR' ? 'Sur autoroute et certaines voies rapides, le dépannage est réglementé : seuls les dépanneurs agréés peuvent intervenir, au tarif réglementé.' : 'Sur autoroute, seuls les dépanneurs autorisés par l’exploitant peuvent intervenir.'}</Alert>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={loc.vehicleAccessible} onChange={(e) => setLoc({ ...loc, vehicleAccessible: e.target.checked })} /> Le véhicule est accessible au dépanneur</label>
            <label className="flex items-center gap-2 text-sm font-medium text-red-700"><input type="checkbox" checked={danger} onChange={(e) => setDanger(e.target.checked)} /> Je suis dans une situation dangereuse</label>
          </>
        )}

        {step === 1 && (
          <>
            <h1 className="text-xl font-bold">Quel véhicule ?</h1>
            {vehicles.data?.length ? (
              <div className="grid gap-2">
                {vehicles.data.map((v) => (
                  <label key={v.id} className={clsx('flex cursor-pointer items-center gap-3 rounded-xl border p-3', vehicleId === v.id ? 'border-brand-500 bg-brand-50' : 'border-slate-200')}>
                    <input type="radio" checked={vehicleId === v.id} onChange={() => setVehicleId(v.id)} />
                    <span className="font-medium">{v.brand} {v.model}</span>
                    <span className="text-sm text-slate-500">{VEHICLE_TYPES[v.type]} · {MOTORISATIONS[v.motorisation]} {v.plate && `· ${v.plate}`}</span>
                  </label>
                ))}
                <label className={clsx('flex cursor-pointer items-center gap-3 rounded-xl border p-3', !vehicleId ? 'border-brand-500 bg-brand-50' : 'border-slate-200')}>
                  <input type="radio" checked={!vehicleId} onChange={() => setVehicleId('')} /> Un autre véhicule
                </label>
              </div>
            ) : null}
            {!vehicleId && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Type"><Select value={newVehicle.type} options={VEHICLE_TYPES} onChange={(e) => setNewVehicle({ ...newVehicle, type: e.target.value })} /></Field>
                <Field label="Motorisation"><Select value={newVehicle.motorisation} options={MOTORISATIONS} onChange={(e) => setNewVehicle({ ...newVehicle, motorisation: e.target.value })} /></Field>
                <Field label="Marque"><Input value={newVehicle.brand} onChange={(e) => setNewVehicle({ ...newVehicle, brand: e.target.value })} /></Field>
                <Field label="Modèle"><Input value={newVehicle.model} onChange={(e) => setNewVehicle({ ...newVehicle, model: e.target.value })} /></Field>
                <Field label="Immatriculation (recommandée)"><Input value={newVehicle.plate} onChange={(e) => setNewVehicle({ ...newVehicle, plate: e.target.value.toUpperCase() })} placeholder="AA-123-AA" /></Field>
                <Field label="Boîte de vitesses"><Select value={newVehicle.gearbox} options={GEARBOX} onChange={(e) => setNewVehicle({ ...newVehicle, gearbox: e.target.value })} /></Field>
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="text-xl font-bold">Quelle est la panne ?</h1>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {categories.data?.map((c) => (
                <button key={c.code} type="button" onClick={() => { setCategory(c.code); setAnswers({}); }} className={clsx('rounded-xl border p-4 text-left', category === c.code ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:bg-slate-50')}>
                  <div className="text-2xl">{CATEGORY_ICONS[c.code]}</div>
                  <div className="mt-1 text-sm font-semibold">{c.label}</div>
                </button>
              ))}
            </div>
            {cat?.questions.length ? (
              <div className="space-y-3 rounded-xl bg-slate-50 p-4">
                <div className="text-sm font-semibold text-slate-700">Quelques questions pour orienter le dépanneur</div>
                {cat.questions.map((q) => (
                  <div key={q.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm">{q.label}</span>
                    <div className="flex gap-1">
                      {(q.type === 'boolean' ? [['true', 'Oui'], ['false', 'Non'], ['', 'Je ne sais pas']] : (q.choices ?? []).map((c) => [c, c])).map(([v, l]) => {
                        const value = q.type === 'boolean' ? (v === '' ? undefined : v === 'true') : v;
                        return (
                          <button key={l} type="button" onClick={() => setAnswers({ ...answers, [q.id]: value })} className={clsx('rounded-lg border px-3 py-1 text-sm', answers[q.id] === value ? 'border-brand-500 bg-brand-600 text-white' : 'border-slate-300 bg-white')}>
                            {l}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="text-xl font-bold">Décrivez la situation</h1>
            <Field label="Description (facultative)"><Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex. : voyant batterie allumé depuis ce matin, la voiture ne redémarre plus." maxLength={2000} /></Field>
            <Field label="Instructions d’accès (facultatif)"><Textarea value={accessNotes} onChange={(e) => setAccessNotes(e.target.value)} placeholder="Code portail, niveau du parking…" maxLength={1000} /></Field>
            <div>
              <div className="mb-2 text-sm font-medium text-slate-700">Photos ({photos.length}/5)</div>
              <div className="flex flex-wrap gap-2">
                {photos.map((p) => (
                  <div key={p.id} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.preview} alt="" className="h-20 w-20 rounded-lg object-cover" />
                    <button type="button" onClick={() => setPhotos(photos.filter((x) => x.id !== p.id))} className="absolute -right-2 -top-2 h-6 w-6 rounded-full bg-slate-800 text-xs text-white" aria-label="Retirer">✕</button>
                  </div>
                ))}
                {photos.length < 5 && (
                  <label className="flex h-20 w-20 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-2xl text-slate-400 hover:bg-slate-50">
                    +<input type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => uploadPhoto(e.target.files)} />
                  </label>
                )}
              </div>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <h1 className="text-xl font-bold">Choisissez la prestation</h1>
            {busy && !options && <Spinner />}
            <div className="grid gap-2">
              {options?.services.map((o) => (
                <label key={o.service.id} className={clsx('flex cursor-pointer gap-3 rounded-xl border p-4', serviceId === o.service.id ? 'border-brand-500 bg-brand-50' : 'border-slate-200', !o.available && !o.needsDestination && 'opacity-60')}>
                  <input type="radio" disabled={!o.available && !o.needsDestination} checked={serviceId === o.service.id} onChange={() => setServiceId(o.service.id)} className="mt-1" />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{o.service.name}</span>
                      {o.suggested && <Badge tone="blue">Recommandé</Badge>}
                      {!o.available && !o.needsDestination && <Badge>Indisponible à proximité</Badge>}
                    </div>
                    <div className="text-sm text-slate-600">{o.service.description}</div>
                    {o.available && <div className="mt-1 text-xs text-slate-500">{o.availableProviders} dépanneur(s) disponible(s) dans votre secteur{o.bestEtaSeconds != null ? ` · arrivée dès ${minutes(o.bestEtaSeconds)}` : ''}</div>}
                    {!o.available && o.coveringProviders > 0 && <div className="mt-1 text-xs text-slate-500">{o.coveringProviders} dépanneur(s) dans le secteur, aucun disponible pour l’instant</div>}
                    {o.needsDestination && <div className="mt-1 text-xs text-amber-700">Indiquez la destination pour obtenir l’estimation</div>}
                  </div>
                  {o.estimate && (
                    <div className="text-right">
                      <div className="font-bold tabular-nums">{o.estimate.regulated ? eur(o.estimate.minCents, o.estimate.currency) : `${eur(o.estimate.minCents, o.estimate.currency)} – ${eur(o.estimate.maxCents, o.estimate.currency)}`}</div>
                      <div className="text-xs text-slate-500">{o.estimate.regulated ? 'tarif réglementé' : 'estimation · espèces'}</div>
                    </div>
                  )}
                </label>
              ))}
            </div>
            {selected?.service.requiresDestination && (
              <div className="space-y-3 rounded-xl bg-slate-50 p-4">
                <div className="font-semibold">Destination du remorquage</div>
                <Select value={destType} options={{ GARAGE: 'Garage', HOME: 'Domicile', CUSTOM: 'Autre adresse' }} onChange={(e) => setDestType(e.target.value)} />
                <AddressSearch near={loc} precise placeholder="Adresse de destination (garage, domicile…)" onPick={(p) => { const d = { type: destType, lat: p.lat, lng: p.lng, address: p.label }; setDest(d); void loadOptions(d); }} />
                {dest && options?.route && <div className="text-sm text-slate-600">Distance de remorquage : {km(options.route.distanceMeters)}</div>}
              </div>
            )}
            {options && !options.services.some((o) => o.available) && (
              <Alert tone="amber">Aucun professionnel n’est disponible pour le moment dans votre secteur. Vous pouvez réessayer dans quelques minutes ou <Link href="/compte?tab=support" className="underline">contacter l’assistance</Link>.</Alert>
            )}
          </>
        )}

        {step === 5 && selected?.estimate && (
          <>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h1 className="text-xl font-bold">Choisissez votre dépanneur</h1>
                <p className="text-sm text-slate-600">Les dépanneurs qui interviennent dans votre secteur, leur disponibilité et leur prix approximatif.</p>
              </div>
              <Button variant="ghost" size="sm" onClick={loadProviders} busy={busy}>↻ Actualiser</Button>
            </div>
            <EstimateCard estimate={selected.estimate} compact />
            {providers ? (
              <ProviderPicker center={[loc.lat, loc.lng]} currency={selected?.estimate?.currency} providers={providers} selectedId={providerId} onSelect={setProviderId} />
            ) : <Spinner />}
            {providers && providers.length > 0 && !providers.some((p) => p.selectable) && (
              <Alert tone="amber">Aucun dépanneur de votre secteur n’est disponible pour le moment. Réessayez dans quelques minutes (bouton « Actualiser ») ou <Link href="/compte?tab=support" className="underline">contactez l’assistance</Link>.</Alert>
            )}
            <p className="text-xs text-slate-500">Prix approximatif : basé sur les prix de référence de la plateforme et les tarifs habituels du dépanneur. Il vous annonce son prix ferme en acceptant ; vous le réglez sur place, en espèces, sans frais de service.</p>
          </>
        )}

        {step === 6 && selected?.estimate && (
          <>
            <h1 className="text-xl font-bold">Récapitulatif</h1>
            <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-slate-500">Lieu</dt><dd>{location.address} ({LOCATION_TYPES[loc.locationType]})</dd>
              <dt className="text-slate-500">Véhicule</dt><dd>{vehicles.data?.find((v) => v.id === vehicleId)?.brand} {vehicles.data?.find((v) => v.id === vehicleId)?.model}</dd>
              <dt className="text-slate-500">Panne</dt><dd>{cat?.label}</dd>
              <dt className="text-slate-500">Prestation</dt><dd>{selected.service.name}</dd>
              {chosen && (<><dt className="text-slate-500">Dépanneur</dt><dd><strong>{chosen.name}</strong>{chosen.company ? ` · ${chosen.company}` : ''}{chosen.etaSeconds != null ? ` · arrivée ~${minutes(chosen.etaSeconds)}` : ''}{chosen.approxPriceCents != null ? ` · ${priceRange(chosen, selected.estimate?.currency)}` : ''}</dd></>)}
              {dest && (<><dt className="text-slate-500">Destination</dt><dd>{dest.address}</dd></>)}
              <dt className="text-slate-500">Estimation</dt><dd className="text-lg font-bold">{selected.estimate.regulated ? `${eur(selected.estimate.minCents, selected.estimate.currency)} (tarif réglementé)` : `${eur(selected.estimate.minCents, selected.estimate.currency)} – ${eur(selected.estimate.maxCents, selected.estimate.currency)}`}</dd>
              <dt className="text-slate-500">Règlement</dt><dd>En espèces, directement au dépanneur, à la fin de l’intervention. Aucun frais de service.</dd>
            </dl>
            <p className="text-xs text-slate-500">En confirmant, vous acceptez les <Link href="/legal/cgu" className="underline">CGU</Link> et les conditions d’utilisation. Votre demande est envoyée à {chosen ? chosen.name : 'votre dépanneur'} ; s’il ne peut pas la prendre, vous pourrez en choisir un autre. L’annulation est gratuite. Le dépanneur qui accepte vous annonce son prix ferme avant de partir ; tout supplément sur place nécessite votre accord.</p>
          </>
        )}

        <Alert>{error}</Alert>
        <div className="flex justify-between gap-2">
          <Button variant="secondary" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>Retour</Button>
          {step < 6 ? (
            <Button onClick={next} disabled={!canNext} busy={busy && (step === 3 || step === 4)}>Continuer</Button>
          ) : (
            <Button variant="accent" size="lg" onClick={confirm} busy={busy}>{chosen ? `Envoyer ma demande à ${chosen.name}` : 'Confirmer ma demande'}</Button>
          )}
        </div>
      </Card>
    </div>
  );
}

/** Identification : compte existant ou commande sans compte, vérifiée par un code envoyé par e-mail (§4.1, REG-002). */
function Identify({ onDone }: { onDone: (b: never) => void }) {
  const [f, setF] = useState({ firstName: '', lastName: '', phone: '', email: '', acceptTerms: false, acceptPrivacy: false });
  const [otp, setOtp] = useState<CodeSent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      setOtp(await api<CodeSent>('/auth/guest/start', { body: f }));
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <div className="mx-auto grid max-w-4xl gap-6 px-4 py-10 md:grid-cols-2">
      <Card className="space-y-3">
        <h2 className="text-lg font-bold">J’ai un compte</h2>
        <p className="text-sm text-slate-600">Retrouvez vos véhicules et votre historique.</p>
        <Link href="/connexion?next=/depannage" className="inline-flex rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white">Se connecter</Link>
        <p className="text-sm">ou <Link href="/inscription" className="text-brand-700 underline">créer un compte</Link></p>
      </Card>
      <Card className="space-y-4">
        <h2 className="text-lg font-bold">Commander sans compte</h2>
        {otp ? (
          <OtpForm phone={f.phone} sent={otp} verifyPath="/auth/guest/verify" resendPath="/auth/guest/start" resendBody={f} onVerified={(b) => onDone(b as never)} />
        ) : (
          <form onSubmit={start} className="space-y-3">
            <CountryNotice />
            <div className="grid grid-cols-2 gap-2">
              <Field label="Prénom"><Input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} required /></Field>
              <Field label="Nom"><Input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} required /></Field>
            </div>
            <Field label="Téléphone mobile" hint="Le dépanneur vous appellera sur ce numéro"><Input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" required /></Field>
            <Field label="Adresse e-mail" hint="Un code de vérification vous sera envoyé"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" required /></Field>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={f.acceptTerms} onChange={(e) => setF({ ...f, acceptTerms: e.target.checked })} required /> J’accepte les CGU</label>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={f.acceptPrivacy} onChange={(e) => setF({ ...f, acceptPrivacy: e.target.checked })} required /> J’ai lu la politique de confidentialité</label>
            <Alert>{error}</Alert>
            <Button className="w-full">Recevoir le code</Button>
          </form>
        )}
      </Card>
    </div>
  );
}
