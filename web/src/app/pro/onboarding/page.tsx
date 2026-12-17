'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Guard } from '@/components/Guard';
import { AreaEditor, Area, Doc, DocList, DocUpload, PVehicle, Svc, Tariff, TariffEditor, VehicleEditor } from '@/components/ProEditors';
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Spinner } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { DOC_TYPES, VERIFICATION } from '@/lib/labels';

interface Me {
  id: string; kind: string; verificationStatus: string; siret?: string; legalStatus?: string; address?: string; ibanLast4?: string; stripeAccountId?: string; rejectionReason?: string;
  documents: Doc[]; services: Array<{ serviceId: string }>; tariffs: Tariff[]; serviceAreas: Area[]; ownedVehicles: PVehicle[];
  checklist: Record<string, boolean | string[]> & { missingDocuments: string[] };
}

const STEPS: Array<[string, string]> = [['identity', 'Identité'], ['documents', 'Justificatifs'], ['services', 'Prestations'], ['vehicles', 'Véhicules'], ['tariffs', 'Tarifs'], ['areas', 'Zones'], ['bankDetails', 'Coordonnées bancaires']];

export default function Onboarding() {
  return (
    <Guard roles={['PROVIDER']}>
      <Inner />
    </Guard>
  );
}

function Inner() {
  const me = useApi<Me>('/providers/me');
  const services = useApi<Svc[]>('/catalog/services');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState({ siret: '', legalStatus: '', address: '', iban: '' });
  const [sel, setSel] = useState<string[]>([]);
  useEffect(() => {
    if (!me.data) return;
    setInfo({ siret: me.data.siret ?? '', legalStatus: me.data.legalStatus ?? '', address: me.data.address ?? '', iban: '' });
    setSel(me.data.services.map((s) => s.serviceId));
  }, [me.data]);

  if (!me.data || !services.data) return <Spinner />;
  const p = me.data;
  const member = p.kind === 'COMPANY_MEMBER';
  const reload = () => void me.reload();
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setError(null);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg(ok);
      reload();
    } catch (e) {
      const ae = e as ApiError;
      const det = ae.details as { missing?: string[]; missingDocuments?: string[] } | undefined;
      setError(det?.missing ? `${ae.message} : ${[...det.missing.map((m) => STEPS.find((s) => s[0] === m)?.[1] ?? m), ...(det.missingDocuments ?? []).map((d) => DOC_TYPES[d])].join(', ')}` : ae.message);
    }
  };
  const editable = ['BROUILLON', 'COMPLEMENT_REQUIRED', 'REFUSE', 'APPROUVE', 'EXPIRE'].includes(p.verificationStatus);
  const requiredDocs = Array.from(new Set([...(member ? ['ID_CARD', 'DRIVING_LICENSE'] : ['ID_CARD', 'DRIVING_LICENSE', 'KBIS', 'INSURANCE_RC_PRO', 'VEHICLE_REGISTRATION', 'INSURANCE_VEHICLE']), ...services.data.filter((s) => sel.includes(s.id)).flatMap((s) => s.requiredDocuments), 'HIGHWAY_APPROVAL', 'PROFESSIONAL_CERTIFICATE', 'OTHER']));
  const myServices = services.data.filter((s) => sel.includes(s.id));

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <PageHeader title="Mon dossier professionnel" subtitle={<>Statut : <Badge tone={p.verificationStatus === 'APPROUVE' ? 'green' : 'amber'}>{VERIFICATION[p.verificationStatus]}</Badge></>} actions={<Link href="/pro" className="text-sm text-brand-700 underline">Tableau de bord</Link>} />
      {p.verificationStatus === 'COMPLEMENT_REQUIRED' && <Alert tone="amber">Des compléments sont demandés : {p.rejectionReason ?? 'consultez vos documents'}.</Alert>}
      {p.verificationStatus === 'REFUSE' && <Alert>Dossier refusé : {p.rejectionReason}</Alert>}
      {['SOUMIS', 'EN_VERIFICATION'].includes(p.verificationStatus) && <Alert tone="blue">Votre dossier est en cours de vérification. Vous serez notifié de la décision.</Alert>}

      <Card>
        <div className="flex flex-wrap gap-2">
          {STEPS.filter(([k]) => !(member && ['vehicles', 'tariffs', 'areas', 'bankDetails', 'identity'].includes(k))).map(([k, l]) => (
            <Badge key={k} tone={p.checklist[k] ? 'green' : 'amber'}>{p.checklist[k] ? '✓' : '•'} {l}</Badge>
          ))}
        </div>
      </Card>
      <Alert tone="green">{msg}</Alert>
      <Alert>{error}</Alert>

      {!member && (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Identité et coordonnées bancaires</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="SIRET"><Input value={info.siret} onChange={(e) => setInfo({ ...info, siret: e.target.value })} /></Field>
            <Field label="Statut juridique"><Input value={info.legalStatus} onChange={(e) => setInfo({ ...info, legalStatus: e.target.value })} /></Field>
            <Field label="Adresse"><Input value={info.address} onChange={(e) => setInfo({ ...info, address: e.target.value })} /></Field>
            <Field label={`IBAN${p.ibanLast4 ? ` (actuel : •••• ${p.ibanLast4})` : ''}`} hint="Chiffré, jamais réaffiché en clair"><Input value={info.iban} onChange={(e) => setInfo({ ...info, iban: e.target.value.replace(/\s/g, '').toUpperCase() })} placeholder="FR76…" /></Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => run(() => api('/providers/me', { method: 'PATCH', body: { siret: info.siret || undefined, legalStatus: info.legalStatus || undefined, address: info.address || undefined, iban: info.iban || undefined } }), 'Informations enregistrées')}>Enregistrer</Button>
            <Button variant="secondary" onClick={() => run(async () => { const r = await api<{ url: string }>('/providers/payment-account/onboarding', { method: 'POST' }); window.location.href = r.url; })}>
              {p.stripeAccountId ? 'Compléter mon compte de paiement' : 'Créer mon compte de paiement (KYC)'}
            </Button>
          </div>
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Prestations proposées</h2>
        {member ? (
          <p className="text-sm text-slate-600">Vos compétences sont attribuées par votre entreprise : {myServices.map((s) => s.name).join(', ') || 'aucune pour le moment'}.</p>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              {services.data.map((s) => (
                <label key={s.id} className="flex items-start gap-2 rounded-xl border border-slate-200 p-3 text-sm">
                  <input type="checkbox" checked={sel.includes(s.id)} onChange={() => setSel(sel.includes(s.id) ? sel.filter((x) => x !== s.id) : [...sel, s.id])} className="mt-1" />
                  <span><strong>{s.name}</strong>{s.requiredDocuments.length > 0 && <span className="block text-xs text-slate-500">Justificatifs : {s.requiredDocuments.map((d) => DOC_TYPES[d]).join(', ')}</span>}</span>
                </label>
              ))}
            </div>
            <Button onClick={() => run(() => api('/providers/services', { method: 'PUT', body: { serviceIds: sel } }), 'Prestations enregistrées')}>Enregistrer les prestations</Button>
          </>
        )}
      </Card>

      {!member && (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Véhicules d’intervention</h2>
          <VehicleEditor vehicles={p.ownedVehicles} basePath="/providers/vehicles" onDone={reload} />
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Justificatifs</h2>
        {p.checklist.missingDocuments.length > 0 && <Alert tone="amber">Manquants : {p.checklist.missingDocuments.map((d) => DOC_TYPES[d]).join(', ')}</Alert>}
        <DocUpload types={requiredDocs} vehicles={p.ownedVehicles} onDone={reload} />
        <DocList docs={p.documents} />
      </Card>

      {!member && (
        <>
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Mes tarifs</h2>
            <TariffEditor services={myServices} tariffs={p.tariffs} basePath="/providers/tariffs" onDone={reload} />
          </Card>
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Zones d’intervention</h2>
            <AreaEditor areas={p.serviceAreas} basePath="/providers/areas" onDone={reload} />
          </Card>
        </>
      )}

      {editable && p.verificationStatus !== 'APPROUVE' && (
        <Button size="lg" variant="accent" className="w-full" onClick={() => run(() => api('/providers/submit', { method: 'POST' }), 'Dossier envoyé pour vérification')}>Envoyer mon dossier pour vérification</Button>
      )}
    </div>
  );
}
