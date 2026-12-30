'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Guard } from '@/components/Guard';
import { AreaEditor, Area, Doc, DocList, DocUpload, PVehicle, Svc, VehicleEditor } from '@/components/ProEditors';
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Spinner } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { DOC_TYPES, VERIFICATION } from '@/lib/labels';
import { t, useLang, tServer } from '@/lib/i18n';

interface Me {
  id: string; kind: string; verificationStatus: string; siret?: string; legalStatus?: string; address?: string; rejectionReason?: string;
  documents: Doc[]; services: Array<{ serviceId: string }>; serviceAreas: Area[]; ownedVehicles: PVehicle[];
  checklist: Record<string, boolean | string[]> & { missingDocuments: string[] };
  documentsRequired: boolean; missingDocuments: string[];
}

const STEPS: Array<[string, string]> = [['identity', 'Identité'], ['documents', 'Justificatifs'], ['services', 'Prestations'], ['vehicles', 'Véhicules'], ['areas', 'Zones']];

export default function Onboarding() {
  useLang();
  return (
    <Guard roles={['PROVIDER']}>
      <Inner />
    </Guard>
  );
}

function Inner() {
  useLang();
  const me = useApi<Me>('/providers/me');
  const services = useApi<Svc[]>('/catalog/services');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState({ siret: '', legalStatus: '', address: '' });
  const [sel, setSel] = useState<string[]>([]);
  useEffect(() => {
    if (!me.data) return;
    setInfo({ siret: me.data.siret ?? '', legalStatus: me.data.legalStatus ?? '', address: me.data.address ?? '' });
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
      setError(det?.missing ? `${ae.message} : ${[...det.missing.map((m) => t(STEPS.find((s) => s[0] === m)?.[1] ?? m)), ...(det.missingDocuments ?? []).map((d) => DOC_TYPES[d])].join(', ')}` : ae.message);
    }
  };
  const editable = ['BROUILLON', 'COMPLEMENT_REQUIRED', 'REFUSE', 'APPROUVE', 'EXPIRE'].includes(p.verificationStatus);
  const requiredDocs = Array.from(new Set([...(member ? ['ID_CARD', 'DRIVING_LICENSE'] : ['ID_CARD', 'DRIVING_LICENSE', 'KBIS', 'INSURANCE_RC_PRO', 'VEHICLE_REGISTRATION', 'INSURANCE_VEHICLE']), ...services.data.filter((s) => sel.includes(s.id)).flatMap((s) => s.requiredDocuments), 'HIGHWAY_APPROVAL', 'PROFESSIONAL_CERTIFICATE', 'OTHER']));
  const myServices = services.data.filter((s) => sel.includes(s.id));

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <PageHeader title={t('Mon dossier professionnel')} subtitle={<>{t('Statut :')}{' '}<Badge tone={p.verificationStatus === 'APPROUVE' ? 'green' : 'amber'}>{VERIFICATION[p.verificationStatus]}</Badge></>} actions={<Link href="/pro" className="text-sm text-brand-700 underline">{t('Tableau de bord')}</Link>} />
      {p.verificationStatus === 'COMPLEMENT_REQUIRED' && <Alert tone="amber">{t('Des compléments sont demandés : {v}.', { v: p.rejectionReason ?? t('consultez vos documents') })}</Alert>}
      {p.verificationStatus === 'REFUSE' && <Alert>{t('Dossier refusé : {rejectionReason}', { rejectionReason: p.rejectionReason })}</Alert>}
      {['SOUMIS', 'EN_VERIFICATION'].includes(p.verificationStatus) && <Alert tone="blue">{t('Votre dossier est en cours de vérification. Vous serez notifié de la décision.')}</Alert>}

      <Card>
        <div className="flex flex-wrap gap-2">
          {STEPS.filter(([k]) => !(member && ['vehicles', 'areas', 'identity'].includes(k))).map(([k, l]) => (
            <Badge key={k} tone={p.checklist[k] ? 'green' : k === 'documents' && !p.documentsRequired ? 'gray' : 'amber'}>{p.checklist[k] ? '✓' : '•'} {t(l)}{k === 'documents' && !p.documentsRequired ? t(' (facultatif)') : ''}</Badge>
          ))}
        </div>
      </Card>
      <Alert tone="green">{msg}</Alert>
      <Alert>{error}</Alert>

      {!member && (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">{t('Identité de l’entreprise')}</h2>
          <p className="text-sm text-slate-600">{t('Pas de coordonnées bancaires ni de grille tarifaire à fournir : vous annoncez librement votre prix à chaque mission (un prix recommandé vous est proposé) et le client vous règle en espèces sur place.')}</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t('Numéro d’entreprise (SIRET, BCE, ICE…)')}><Input value={info.siret} onChange={(e) => setInfo({ ...info, siret: e.target.value })} /></Field>
            <Field label={t('Statut juridique')}><Input value={info.legalStatus} onChange={(e) => setInfo({ ...info, legalStatus: e.target.value })} /></Field>
            <Field label={t('Adresse')}><Input value={info.address} onChange={(e) => setInfo({ ...info, address: e.target.value })} /></Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => run(() => api('/providers/me', { method: 'PATCH', body: { siret: info.siret || undefined, legalStatus: info.legalStatus || undefined, address: info.address || undefined } }), t('Informations enregistrées'))}>{t('Enregistrer')}</Button>
          </div>
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">{t('Prestations proposées')}</h2>
        {member ? (
          <p className="text-sm text-slate-600">{t('Vos compétences sont attribuées par votre entreprise :')}{' '}{myServices.map((s) => s.name).join(', ') || t('aucune pour le moment')}.</p>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              {services.data.map((s) => (
                <label key={s.id} className="flex items-start gap-2 rounded-xl border border-slate-200 p-3 text-sm">
                  <input type="checkbox" checked={sel.includes(s.id)} onChange={() => setSel(sel.includes(s.id) ? sel.filter((x) => x !== s.id) : [...sel, s.id])} className="mt-1" />
                  <span><strong>{tServer(s.name)}</strong>{s.requiredDocuments.length > 0 && <span className="block text-xs text-slate-500">{t('Justificatifs :')}{' '}{s.requiredDocuments.map((d) => DOC_TYPES[d]).join(', ')}</span>}</span>
                </label>
              ))}
            </div>
            <Button onClick={() => run(() => api('/providers/services', { method: 'PUT', body: { serviceIds: sel } }), t('Prestations enregistrées'))}>{t('Enregistrer les prestations')}</Button>
          </>
        )}
      </Card>

      {!member && (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">{t('Véhicules d’intervention')}</h2>
          <VehicleEditor vehicles={p.ownedVehicles} basePath="/providers/vehicles" onDone={reload} />
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">{t('Justificatifs')}</h2>
        {!p.documentsRequired && <p className="text-sm text-slate-600">{t('Facultatifs pour l’instant : vous pouvez envoyer votre dossier et commencer sans eux, puis les ajouter quand vous voulez. Ils rassurent les clients et accélèrent la validation.')}</p>}
        {p.missingDocuments.length > 0 && <Alert tone={p.documentsRequired ? 'amber' : 'blue'}>{t('À fournir (ou en attente de validation) :')}{' '}{p.missingDocuments.map((d) => DOC_TYPES[d] ?? d).join(', ')}</Alert>}
        <DocUpload types={requiredDocs} vehicles={p.ownedVehicles} onDone={reload} />
        <DocList docs={p.documents} />
      </Card>

      {!member && (
        <>
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">{t('Zones d’intervention')}</h2>
            <AreaEditor areas={p.serviceAreas} basePath="/providers/areas" onDone={reload} />
          </Card>
        </>
      )}

      {editable && p.verificationStatus !== 'APPROUVE' && (
        <Button size="lg" variant="accent" className="w-full" onClick={() => run(() => api('/providers/submit', { method: 'POST' }), t('Dossier envoyé pour vérification'))}>{t('Envoyer mon dossier pour vérification')}</Button>
      )}
    </div>
  );
}
