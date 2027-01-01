'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CountrySelect } from '@/components/CountrySelect';
import { CodeSent, OtpForm } from '@/components/OtpForm';
import { CountryNotice } from '@/components/CountryNotice';
import { Alert, Button, Card, Field, Input, PasswordInput, Tabs } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCountry } from '@/lib/country';
import { t, useLang } from '@/lib/i18n';

export default function ProRegister() {
  useLang();
  const { setSession } = useAuth();
  const router = useRouter();
  const [kind, setKind] = useState<'INDEPENDENT' | 'COMPANY'>('INDEPENDENT');
  const { code: cc, country, hint } = useCountry();
  const bizLabel = country?.businessIdLabel ?? 'SIRET';
  const fr = cc === 'FR';
  const [acc, setAcc] = useState({ firstName: '', lastName: '', phone: '', email: '', city: '', password: '', acceptTerms: false, acceptPrivacy: false });
  const [ind, setInd] = useState({ siret: '', legalStatus: 'Micro-entreprise', address: '' });
  const [co, setCo] = useState({ legalName: '', tradeName: '', siret: '', vatNumber: '', headOfficeAddress: '', legalRepresentative: '', billingEmail: '', billingAddress: '' });
  const [ownerIsTechnician, setOwnerIsTechnician] = useState(true);
  const [otp, setOtp] = useState<(CodeSent & { phone: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = kind === 'INDEPENDENT'
        ? { accountType: kind, account: acc, ...ind }
        : { accountType: kind, account: acc, company: { ...co, tradeName: co.tradeName || undefined, vatNumber: co.vatNumber || undefined, legalRepresentative: co.legalRepresentative || `${acc.firstName} ${acc.lastName}`, billingAddress: co.billingAddress || co.headOfficeAddress, billingEmail: co.billingEmail || acc.email }, ownerIsTechnician };
      const r = await api<CodeSent>('/providers/register', { body });
      setOtp({ ...r, phone: acc.phone });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const a = (k: keyof typeof acc) => (e: React.ChangeEvent<HTMLInputElement>) => setAcc({ ...acc, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <Card className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold">{t('Devenir dépanneur partenaire')}</h1>
          <p className="text-sm text-slate-600">{t('Recevez des missions près de chez vous. Votre dossier (identité, numéro d’entreprise, véhicules) est vérifié avant activation.')}</p>
        </div>
        {otp ? (
          <OtpForm phone={otp.phone} sent={otp} verifyPath="/auth/verify-phone" resendPath="/auth/send-otp" onVerified={(b) => { setSession(b); router.push(b.user.roles.includes('PROVIDER') ? '/pro/onboarding' : '/pro/entreprise'); }} />
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <Tabs tabs={[['INDEPENDENT', t('Dépanneur indépendant')], ['COMPANY', t('Entreprise de dépannage')]]} value={kind} onChange={(v) => setKind(v as typeof kind)} />
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('Pays d’activité')}><CountrySelect wide /></Field>
              <Field label={t('Ville')}><Input value={acc.city} onChange={a('city')} autoComplete="address-level2" maxLength={120} required /></Field>
            </div>
            <CountryNotice />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Prénom')}><Input value={acc.firstName} onChange={a('firstName')} required /></Field>
              <Field label={t('Nom')}><Input value={acc.lastName} onChange={a('lastName')} required /></Field>
              <Field label={t('Téléphone mobile{v}', { v: country ? ` (${country.phonePrefix})` : '' })}><Input type="tel" value={acc.phone} onChange={a('phone')} placeholder={hint.phone} required /></Field>
              <Field label="E-mail"><Input type="email" value={acc.email} onChange={a('email')} required /></Field>
              <div className="sm:col-span-2"><Field label={t('Mot de passe')} hint={t('10 caractères, majuscule, minuscule, chiffre')}><PasswordInput value={acc.password} onChange={a('password')} required /></Field></div>
            </div>
            {kind === 'INDEPENDENT' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={bizLabel} hint={fr ? t('14 chiffres') : undefined}><Input value={ind.siret} onChange={(e) => setInd({ ...ind, siret: fr ? e.target.value.replace(/\s/g, '') : e.target.value })} maxLength={fr ? 14 : 30} required /></Field>
                <Field label={t('Statut juridique')}><Input value={ind.legalStatus} onChange={(e) => setInd({ ...ind, legalStatus: e.target.value })} /></Field>
                <div className="sm:col-span-2"><Field label={t('Adresse professionnelle')}><Input value={ind.address} onChange={(e) => setInd({ ...ind, address: e.target.value })} /></Field></div>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t('Raison sociale')}><Input value={co.legalName} onChange={(e) => setCo({ ...co, legalName: e.target.value })} required /></Field>
                <Field label={t('Nom commercial')}><Input value={co.tradeName} onChange={(e) => setCo({ ...co, tradeName: e.target.value })} /></Field>
                <Field label={bizLabel} hint={fr ? t('14 chiffres') : undefined}><Input value={co.siret} onChange={(e) => setCo({ ...co, siret: fr ? e.target.value.replace(/\s/g, '') : e.target.value })} maxLength={fr ? 14 : 30} required /></Field>
                <Field label={t('N° TVA intracommunautaire')}><Input value={co.vatNumber} onChange={(e) => setCo({ ...co, vatNumber: e.target.value })} /></Field>
                <div className="sm:col-span-2"><Field label={t('Adresse du siège')}><Input value={co.headOfficeAddress} onChange={(e) => setCo({ ...co, headOfficeAddress: e.target.value })} required /></Field></div>
                <Field label={t('Représentant légal')}><Input value={co.legalRepresentative} onChange={(e) => setCo({ ...co, legalRepresentative: e.target.value })} placeholder={t('Vous par défaut')} /></Field>
                <Field label={t('E-mail de facturation')}><Input type="email" value={co.billingEmail} onChange={(e) => setCo({ ...co, billingEmail: e.target.value })} placeholder={t('Votre e-mail par défaut')} /></Field>
                <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={ownerIsTechnician} onChange={(e) => setOwnerIsTechnician(e.target.checked)} />{' '}{t('J’interviens moi-même sur le terrain')}</label>
              </div>
            )}
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={acc.acceptTerms} onChange={a('acceptTerms')} required />{' '}{t('J’accepte les')}{' '}<Link href="/legal/cgu" className="underline">{t('conditions générales')}</Link>{' '}{t('et le mandat de facturation')}</label>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={acc.acceptPrivacy} onChange={a('acceptPrivacy')} required />{' '}{t('J’ai lu la')}{' '}<Link href="/legal/confidentialite" className="underline">{t('politique de confidentialité')}</Link></label>
            <Alert>{error}</Alert>
            <Button className="w-full" size="lg" busy={busy}>{t('Créer mon compte professionnel')}</Button>
          </form>
        )}
      </Card>
    </div>
  );
}
