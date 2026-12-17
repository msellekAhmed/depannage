'use client';
import { useState } from 'react';
import { Audit, Catalog, Commissions, Settings, Users } from '@/components/admin/Config';
import { Dashboard } from '@/components/admin/Dashboard';
import { Finance, Tickets } from '@/components/admin/Finance';
import { CompaniesList, ProvidersList, RequestsList } from '@/components/admin/Lists';
import { Guard } from '@/components/Guard';
import { PageHeader, Tabs } from '@/components/ui';
import { useAuth } from '@/lib/auth';

export default function AdminPage() {
  return (
    <Guard roles={['ADMIN', 'SUPPORT']}>
      <Admin />
    </Guard>
  );
}

function Admin() {
  const { has } = useAuth();
  const admin = has('ADMIN');
  const [tab, setTab] = useState('dashboard');
  const tabs: Array<[string, string]> = [
    ['dashboard', 'Tableau de bord'], ['requests', 'Demandes'], ['providers', 'Professionnels'], ['companies', 'Entreprises'], ['tickets', 'Réclamations'],
    ...(admin ? ([['catalog', 'Prestations & tarifs'], ['commissions', 'Commissions'], ['finance', 'Finances'], ['users', 'Utilisateurs'], ['settings', 'Paramètres'], ['audit', 'Journal d’audit']] as Array<[string, string]>) : []),
  ];
  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <PageHeader title="Back-office" subtitle={admin ? 'Administrateur plateforme' : 'Support (droits limités)'} />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="mt-6">
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'requests' && <RequestsList />}
        {tab === 'providers' && <ProvidersList />}
        {tab === 'companies' && <CompaniesList />}
        {tab === 'tickets' && <Tickets />}
        {tab === 'catalog' && <Catalog />}
        {tab === 'commissions' && <Commissions />}
        {tab === 'finance' && <Finance />}
        {tab === 'users' && <Users />}
        {tab === 'settings' && <Settings />}
        {tab === 'audit' && <Audit />}
      </div>
    </div>
  );
}
