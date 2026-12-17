'use client';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js/pure';
import type { Stripe } from '@stripe/stripe-js';
import { useState } from 'react';
import { api } from '@/lib/api';
import { eur } from '@/lib/format';
import { Alert, Button } from './ui';

const KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
let stripePromise: Promise<Stripe | null> | null = null;

interface Checkout { paymentId: string; gateway: string; clientSecret: string; amountCents: number }

/**
 * Paiement de l'intervention (ou des frais d'annulation). La confirmation finale provient
 * exclusivement de la notification serveur (webhook) — l'interface attend la mise à jour du statut (REG-031).
 */
export function PaymentPanel({ requestId, amountCents, onDone }: { requestId: string; amountCents: number; onDone: () => void }) {
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      setCheckout(await api<Checkout>('/payments/checkout', { body: { requestId } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const awaitConfirmation = async (paymentId: string) => {
    setWaiting(true);
    for (let i = 0; i < 30; i++) {
      const p = await api<{ status: string; failureReason?: string }>(`/payments/${paymentId}`).catch(() => null);
      if (p?.status === 'SUCCEEDED') return onDone();
      if (p?.status === 'FAILED') {
        setWaiting(false);
        setCheckout(null);
        return setError(`Paiement refusé${p.failureReason ? ` : ${p.failureReason}` : ''}. Vous pouvez réessayer avec un autre moyen de paiement.`);
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    setWaiting(false);
    onDone();
  };

  const simulate = async (outcome: 'succeeded' | 'failed') => {
    if (!checkout) return;
    setBusy(true);
    try {
      await api(`/payments/${checkout.paymentId}/dev-simulate`, { body: { outcome } });
      await awaitConfirmation(checkout.paymentId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (waiting) return <Alert tone="blue">Paiement en cours de confirmation par notre prestataire…</Alert>;
  return (
    <div className="space-y-3">
      <Alert>{error}</Alert>
      {!checkout ? (
        <Button variant="accent" size="lg" className="w-full" onClick={start} busy={busy}>Payer {eur(amountCents)}</Button>
      ) : checkout.gateway === 'stripe' && KEY ? (
        <Elements stripe={(stripePromise ??= loadStripe(KEY))} options={{ clientSecret: checkout.clientSecret, locale: 'fr' }}>
          <StripeForm amountCents={checkout.amountCents} onSubmitted={() => awaitConfirmation(checkout.paymentId)} onError={setError} />
        </Elements>
      ) : (
        <div className="space-y-2 rounded-xl border border-dashed border-amber-400 bg-amber-50 p-4">
          <div className="text-sm font-semibold text-amber-900">Environnement de démonstration — prestataire de paiement simulé</div>
          <p className="text-xs text-amber-800">Le résultat est transmis via une notification serveur signée, comme en production.</p>
          <div className="flex gap-2">
            <Button onClick={() => simulate('succeeded')} busy={busy}>Simuler un paiement accepté</Button>
            <Button variant="secondary" onClick={() => simulate('failed')} disabled={busy}>Simuler un refus</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function StripeForm({ amountCents, onSubmitted, onError }: { amountCents: number; onSubmitted: () => void; onError: (m: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    const { error } = await stripe.confirmPayment({ elements, redirect: 'if_required', confirmParams: { return_url: window.location.href } });
    setBusy(false);
    if (error) onError(error.message ?? 'Paiement refusé');
    else onSubmitted();
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <PaymentElement />
      <Button variant="accent" size="lg" className="w-full" busy={busy} disabled={!stripe}>Payer {eur(amountCents)}</Button>
    </form>
  );
}
