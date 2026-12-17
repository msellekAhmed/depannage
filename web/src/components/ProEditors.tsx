'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date, eur } from '@/lib/format';
import { DOC_TYPES, EQUIPMENT, PROVIDER_VEHICLES, VEHICLE_TYPES } from '@/lib/labels';
import { AddressSearch } from './AddressSearch';
import { Alert, Badge, Button, Card, Field, Input, MoneyBadge, Modal, Select, Table } from './ui';

export interface Doc { id: string; type: string; status: string; expiresAt?: string; rejectionReason?: string; createdAt: string; providerVehicleId?: string }
export interface Svc { id: string; code: string; name: string; requiredDocuments: string[]; requiredEquipment: string[]; requiresDestination: boolean }
export interface PVehicle { id: string; type: string; plate: string; brand?: string; model?: string; maxTowWeightKg?: number; supportedVehicleTypes: string[]; equipment: string[]; active: boolean }
export interface Tariff { serviceId: string; basePriceCents: number; travelFeeCents: number; perKmCents: number; includedKm: number; minimumCents: number; nightSurchargeBps: number; weekendSurchargeBps: number; priceType: string }
export interface Area { id: string; name: string; centerLat: number; centerLng: number; radiusKm: number; allowsHighway: boolean }

const toCents = (v: string) => Math.round(Number(v.replace(',', '.') || 0) * 100);
const fromCents = (c?: number) => (c == null ? '' : (c / 100).toFixed(2));

/** Téléversement d'un justificatif (PDF/JPEG/PNG, contrôle du type réel côté serveur). */
export function DocUpload({ types, forCompany, vehicles, onDone }: { types: string[]; forCompany?: boolean; vehicles?: PVehicle[]; onDone: () => void }) {
  const [type, setType] = useState(types[0] ?? 'OTHER');
  const [expiresAt, setExpiresAt] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const vehicleDoc = ['VEHICLE_REGISTRATION', 'INSURANCE_VEHICLE'].includes(type);
  const submit = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append('file', file);
    form.append('type', type);
    if (expiresAt) form.append('expiresAt', new Date(expiresAt).toISOString());
    if (forCompany && !vehicleDoc) form.append('forCompany', 'true');
    if (vehicleDoc && vehicleId) form.append('providerVehicleId', vehicleId);
    try {
      await api('/providers/documents', { form });
      setFile(null);
      setExpiresAt('');
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid items-end gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-4">
      <Field label="Type de document"><Select value={type} options={Object.fromEntries(types.map((t) => [t, DOC_TYPES[t] ?? t]))} onChange={(e) => setType(e.target.value)} /></Field>
      {vehicleDoc && vehicles?.length ? (
        <Field label="Véhicule"><Select value={vehicleId} placeholder="Choisir" options={Object.fromEntries(vehicles.map((v) => [v.id, v.plate]))} onChange={(e) => setVehicleId(e.target.value)} /></Field>
      ) : null}
      <Field label="Date d’expiration"><Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} /></Field>
      <Field label="Fichier (PDF, JPG, PNG)"><input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" /></Field>
      <Button onClick={submit} busy={busy} disabled={!file || (vehicleDoc && !!vehicles?.length && !vehicleId)}>Téléverser</Button>
      {error && <div className="sm:col-span-4"><Alert>{error}</Alert></div>}
    </div>
  );
}

export function DocList({ docs }: { docs: Doc[] }) {
  return (
    <Table
      head={['Document', 'Statut', 'Expiration', 'Déposé le']}
      rows={docs.map((d) => [
        DOC_TYPES[d.type] ?? d.type,
        <div key="s"><MoneyBadge status={d.status} />{d.rejectionReason && <div className="mt-1 text-xs text-red-600">{d.rejectionReason}</div>}</div>,
        d.expiresAt ? date(d.expiresAt) : '—',
        date(d.createdAt),
      ])}
      empty="Aucun document déposé"
    />
  );
}

const EMPTY_PV = { type: 'SERVICE_VAN', plate: '', brand: '', model: '', maxTowWeightKg: '', supportedVehicleTypes: ['CITY_CAR', 'SEDAN', 'SUV'], equipment: [] as string[] };

export function VehicleEditor({ vehicles, basePath, onDone }: { vehicles: PVehicle[]; basePath: string; onDone: () => void }) {
  const [edit, setEdit] = useState<{ id?: string; f: typeof EMPTY_PV; active?: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const save = async () => {
    if (!edit) return;
    setError(null);
    try {
      const body = { ...edit.f, brand: edit.f.brand || undefined, model: edit.f.model || undefined, maxTowWeightKg: edit.f.maxTowWeightKg ? Number(edit.f.maxTowWeightKg) : undefined, ...(edit.id ? { active: edit.active } : {}) };
      await api(edit.id ? `${basePath}/${edit.id}` : basePath, { method: edit.id ? 'PUT' : 'POST', body });
      setEdit(null);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="space-y-3">
      <Table
        head={['Véhicule', 'Immatriculation', 'Équipements', 'Statut', '']}
        rows={vehicles.map((v) => [
          `${PROVIDER_VEHICLES[v.type]} ${v.brand ?? ''} ${v.model ?? ''}`, v.plate, v.equipment.map((e) => EQUIPMENT[e]).join(', ') || '—',
          v.active ? <Badge key="a" tone="green">Actif</Badge> : <Badge key="a">Inactif</Badge>,
          <Button key="e" size="sm" variant="secondary" onClick={() => setEdit({ id: v.id, active: v.active, f: { ...EMPTY_PV, ...v, brand: v.brand ?? '', model: v.model ?? '', maxTowWeightKg: v.maxTowWeightKg ? String(v.maxTowWeightKg) : '' } })}>Modifier</Button>,
        ])}
        empty="Aucun véhicule d’intervention"
      />
      <Button onClick={() => setEdit({ f: EMPTY_PV })}>Ajouter un véhicule</Button>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Véhicule d’intervention">
        {edit && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Type"><Select value={edit.f.type} options={PROVIDER_VEHICLES} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, type: e.target.value } })} /></Field>
              <Field label="Immatriculation"><Input value={edit.f.plate} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, plate: e.target.value.toUpperCase() } })} /></Field>
              <Field label="Marque"><Input value={edit.f.brand} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, brand: e.target.value } })} /></Field>
              <Field label="Modèle"><Input value={edit.f.model} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, model: e.target.value } })} /></Field>
              <Field label="Poids remorquable max (kg)"><Input type="number" value={edit.f.maxTowWeightKg} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, maxTowWeightKg: e.target.value } })} /></Field>
            </div>
            <div>
              <div className="mb-1 text-sm font-medium">Véhicules pris en charge</div>
              <div className="flex flex-wrap gap-2">{Object.entries(VEHICLE_TYPES).map(([k, l]) => <label key={k} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={edit.f.supportedVehicleTypes.includes(k)} onChange={() => setEdit({ ...edit, f: { ...edit.f, supportedVehicleTypes: toggle(edit.f.supportedVehicleTypes, k) } })} />{l}</label>)}</div>
            </div>
            <div>
              <div className="mb-1 text-sm font-medium">Équipements</div>
              <div className="grid grid-cols-2 gap-1">{Object.entries(EQUIPMENT).map(([k, l]) => <label key={k} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={edit.f.equipment.includes(k)} onChange={() => setEdit({ ...edit, f: { ...edit.f, equipment: toggle(edit.f.equipment, k) } })} />{l}</label>)}</div>
            </div>
            {edit.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Véhicule actif</label>}
            <Alert>{error}</Alert>
            <Button className="w-full" onClick={save} disabled={edit.f.plate.length < 4}>Enregistrer</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function TariffEditor({ services, tariffs, basePath, onDone }: { services: Svc[]; tariffs: Tariff[]; basePath: string; onDone: () => void }) {
  const [edit, setEdit] = useState<{ svc: Svc; f: Record<string, string> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = (svc: Svc) => {
    const t = tariffs.find((x) => x.serviceId === svc.id);
    setEdit({
      svc,
      f: {
        base: fromCents(t?.basePriceCents), travel: fromCents(t?.travelFeeCents), perKm: fromCents(t?.perKmCents), includedKm: String(t?.includedKm ?? 0),
        minimum: fromCents(t?.minimumCents), night: String((t?.nightSurchargeBps ?? 0) / 100), weekend: String((t?.weekendSurchargeBps ?? 0) / 100), priceType: t?.priceType ?? 'FIXED',
      },
    });
  };
  const save = async () => {
    if (!edit) return;
    setError(null);
    const f = edit.f;
    try {
      await api(`${basePath}/${edit.svc.id}`, {
        method: 'PUT',
        body: {
          basePriceCents: toCents(f.base), travelFeeCents: toCents(f.travel), perKmCents: toCents(f.perKm), includedKm: Number(f.includedKm) || 0, minimumCents: toCents(f.minimum),
          nightSurchargeBps: Math.round(Number(f.night || 0) * 100), weekendSurchargeBps: Math.round(Number(f.weekend || 0) * 100), priceType: f.priceType,
        },
      });
      setEdit(null);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <>
      <Table
        head={['Prestation', 'Prix de base HT', 'Déplacement HT', 'Km sup.', 'Majorations', '']}
        rows={services.map((s) => {
          const t = tariffs.find((x) => x.serviceId === s.id);
          return [
            s.name, t ? eur(t.basePriceCents) : <Badge key="b" tone="amber">À définir</Badge>, t ? eur(t.travelFeeCents) : '—', t ? `${eur(t.perKmCents)}/km au-delà de ${t.includedKm} km` : '—',
            t ? `nuit +${t.nightSurchargeBps / 100}% · WE +${t.weekendSurchargeBps / 100}%` : '—',
            <Button key="e" size="sm" variant="secondary" onClick={() => open(s)}>{t ? 'Modifier' : 'Définir'}</Button>,
          ];
        })}
        empty="Sélectionnez d’abord des prestations"
      />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Tarif — ${edit?.svc.name ?? ''}`}>
        {edit && (
          <div className="space-y-3">
            <Alert tone="blue">Montants hors taxes. Ils doivent respecter les fourchettes fixées par la plateforme et, le cas échéant, les tarifs réglementés.</Alert>
            <div className="grid gap-3 sm:grid-cols-2">
              {([['base', 'Prix de base (€ HT)'], ['travel', 'Frais de déplacement (€ HT)'], ['perKm', 'Prix par km (€ HT)'], ['includedKm', 'Km inclus'], ['minimum', 'Minimum facturé (€ HT)'], ['night', 'Majoration nuit (%)'], ['weekend', 'Majoration week-end (%)']] as const).map(([k, l]) => (
                <Field key={k} label={l}><Input inputMode="decimal" value={edit.f[k]} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, [k]: e.target.value } })} /></Field>
              ))}
              <Field label="Type de prix"><Select value={edit.f.priceType} options={{ FIXED: 'Prix ferme', ESTIMATE: 'Estimatif' }} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, priceType: e.target.value } })} /></Field>
            </div>
            <Alert>{error}</Alert>
            <Button className="w-full" onClick={save}>Enregistrer</Button>
          </div>
        )}
      </Modal>
    </>
  );
}

export function AreaEditor({ areas, basePath, onDone }: { areas: Area[]; basePath: string; onDone: () => void }) {
  const [f, setF] = useState<{ name: string; lat?: number; lng?: number; radiusKm: string; allowsHighway: boolean }>({ name: '', radiusKm: '20', allowsHighway: false });
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    setError(null);
    try {
      await api(basePath, { body: { name: f.name, centerLat: f.lat, centerLng: f.lng, radiusKm: Number(f.radiusKm), allowsHighway: f.allowsHighway } });
      setF({ name: '', radiusKm: '20', allowsHighway: false });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const del = async (id: string) => {
    await api(`${basePath}/${id}`, { method: 'DELETE' });
    onDone();
  };
  return (
    <div className="space-y-3">
      <Table head={['Zone', 'Rayon', 'Autoroute', '']} rows={areas.map((a) => [a.name, `${a.radiusKm} km`, a.allowsHighway ? 'Oui (agrément requis)' : 'Non', <Button key="d" size="sm" variant="ghost" onClick={() => del(a.id)}>Supprimer</Button>])} empty="Aucune zone d’intervention" />
      <Card className="grid items-end gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2"><Field label="Centre de la zone"><AddressSearch onPick={(p) => setF({ ...f, lat: p.lat, lng: p.lng, name: f.name || p.city || p.label.split(',')[0] })} placeholder="Ville ou adresse" /></Field></div>
        <Field label="Nom"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Rayon (km)"><Input type="number" min={1} max={200} value={f.radiusKm} onChange={(e) => setF({ ...f, radiusKm: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" checked={f.allowsHighway} onChange={(e) => setF({ ...f, allowsHighway: e.target.checked })} /> Intervention sur autoroute (agrément requis)</label>
        <Button onClick={add} disabled={!f.lat || !f.name}>Ajouter</Button>
        {error && <div className="sm:col-span-4"><Alert>{error}</Alert></div>}
      </Card>
    </div>
  );
}
