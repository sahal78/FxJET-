import {
  Check,
  CreditCard,
  ExternalLink,
  Loader2,
  MessageCircle,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  normalizeUrl,
  type SubscriptionPlan,
} from '../data/defaultProfile';
import type { SubscriberAccessInfo } from './MarketAiAnalyzer';

function formatPlanPrice(price: number, currency: string): string {
  return `${price.toLocaleString('fr-FR')} ${currency.trim() || 'FCFA'}`;
}

export function SubscriptionsSection({
  plans,
  brandName = 'FXJET',
  saspayConfigured = false,
  activePlanLabel = null,
  supportUrl,
  onSubscriberActivated,
}: {
  plans: SubscriptionPlan[];
  brandName?: string;
  saspayConfigured?: boolean;
  activePlanLabel?: string | null;
  supportUrl?: string;
  onSubscriberActivated?: (info: SubscriberAccessInfo) => void;
}) {
  const defaultSelectedId =
    plans.find((p) => p.featured)?.id ?? plans[0]?.id ?? '';
  const [selectedTierId, setSelectedTierId] = useState<string>(defaultSelectedId);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(
    null
  );
  const [copiedRef, setCopiedRef] = useState(false);

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingClaim, setPendingClaim] = useState<{
    requestId: string;
    claimSecret: string;
    planLabel: string;
    checkoutUrl?: string;
  } | null>(null);
  const [rejectedReason, setRejectedReason] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingClaim || !selectedPlan) return;
    let active = true;

    const checkClaim = async () => {
      try {
        const res = await fetch(
          `/api/payments/${encodeURIComponent(pendingClaim.requestId)}/claim`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ claimSecret: pendingClaim.claimSecret }),
          }
        );
        const payload = (await res.json()) as {
          status?: string;
          token?: string;
          planLabel?: string;
          expiresAt?: string;
          error?: string;
        };
        if (!active) return;
        if (
          payload.status === 'approved' &&
          payload.token &&
          payload.expiresAt
        ) {
          const resolvedPlan = payload.planLabel || pendingClaim.planLabel;
          setPendingClaim(null);
          setSelectedPlan(null);
          onSubscriberActivated?.({
            token: payload.token,
            planLabel: resolvedPlan,
            expiresAt: payload.expiresAt,
          });
          return;
        }
        if (payload.status === 'rejected' || payload.status === 'expired') {
          setPendingClaim(null);
          setRejectedReason(
            payload.error || 'Le paiement n’a pas encore été confirmé.'
          );
        }
      } catch {
        // Retry on next poll
      }
    };

    const timer = window.setInterval(() => {
      void checkClaim();
    }, 3000);
    void checkClaim();

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [pendingClaim, selectedPlan, onSubscriberActivated]);

  useEffect(() => {
    if (!plans.length) return;
    if (!plans.some((p) => p.id === selectedTierId)) {
      setSelectedTierId(
        plans.find((p) => p.featured)?.id ?? plans[0].id
      );
    }
  }, [plans, selectedTierId]);

  if (!plans.length) return null;

  const activeTier =
    plans.find((p) => p.id === selectedTierId) ??
    plans.find((p) => p.featured) ??
    plans[0];

  const supportHref = normalizeUrl(supportUrl);

  const openPlanModal = (plan: SubscriptionPlan) => {
    setCopiedRef(false);
    setSubmitError(null);
    setRejectedReason(null);
    setPendingClaim(null);
    setSelectedPlan(plan);
  };

  const handleCopySummary = async (plan: SubscriptionPlan) => {
    const text = `Abonnement IA ${brandName} — ${plan.duration} (${formatPlanPrice(plan.price, plan.currency)})`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSasPayCheckout = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPlan || submitting) return;

    const trimmedName = customerName.trim();
    const trimmedEmail = customerEmail.trim();
    if (trimmedName.length < 2) {
      setSubmitError('Veuillez indiquer votre nom complet.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setSubmitError('Veuillez indiquer une adresse email valide.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setRejectedReason(null);

    try {
      const res = await fetch('/api/saspay/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          planId: selectedPlan.id,
          customerName: trimmedName,
          customerEmail: trimmedEmail,
        }),
      });

      const payload = (await res.json()) as {
        configured?: boolean;
        requestId?: string;
        claimSecret?: string;
        checkoutUrl?: string;
        planLabel?: string;
        error?: string;
      };

      if (res.status === 503 || payload.configured === false) {
        throw new Error(
          payload.error ||
            'SasPay n’est pas encore activé (ajoutez SASPAY_API_KEY dans Settings > Secrets).'
        );
      }

      if (
        !res.ok ||
        !payload.requestId ||
        !payload.claimSecret ||
        !payload.checkoutUrl
      ) {
        throw new Error(
          payload.error || 'Impossible de lancer le paiement SasPay.'
        );
      }

      setPendingClaim({
        requestId: payload.requestId,
        claimSecret: payload.claimSecret,
        planLabel: payload.planLabel || selectedPlan.duration,
        checkoutUrl: payload.checkoutUrl,
      });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la création du paiement SasPay.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelCheckout = async () => {
    const activeClaim = pendingClaim;
    setPendingClaim(null);
    if (!activeClaim) return;
    try {
      await fetch(
        `/api/saspay/checkout/${encodeURIComponent(activeClaim.requestId)}/cancel`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ claimSecret: activeClaim.claimSecret }),
        }
      );
    } catch {
      // Ignore cancel error locally
    }
  };

  return (
    <section id="abonnements" aria-label="Abonnements IA">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
        <div className="lg:col-span-5">
          <p className="text-xs font-semibold tracking-wide text-amber-400">
            Accès IA &amp; Signaux
          </p>
          <h2 className="font-display-serif mt-1 text-3xl font-bold text-white">
            Abonnements IA
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            {activePlanLabel
              ? `Formule actuelle : ${activePlanLabel}. Choisissez un autre plan ci-contre si vous souhaitez changer ou renouveler votre abonnement IA.`
              : `Sélectionnez votre formule pour débloquer automatiquement le terminal d'analyse IA ${brandName} après paiement SasPay.`}
          </p>

          <ul className="mt-5 space-y-2.5 border-t border-white/10 pt-5 text-xs text-slate-300">
            <li className="flex items-center gap-2.5">
              <Check
                className="h-4 w-4 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
              <span>Crypto, Forex / Or, Indices Synthétiques Deriv &amp; P2P CFA</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Check
                className="h-4 w-4 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
              <span>Tracés automatiques des zones sur graphiques et captures</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Check
                className="h-4 w-4 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
              <span>Activation instantanée après règlement · déconnexion auto à l&apos;échéance</span>
            </li>
          </ul>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#11151E] p-5 lg:col-span-7">
          <div className="space-y-2.5" role="radiogroup" aria-label="Plans d'abonnement IA">
            {plans.map((plan) => {
              const discountPct =
                plan.oldPrice && plan.oldPrice > plan.price
                  ? Math.round((1 - plan.price / plan.oldPrice) * 100)
                  : null;
              const isSelected = activeTier.id === plan.id;
              const isCurrentActive =
                Boolean(activePlanLabel) &&
                activePlanLabel?.trim().toLowerCase() ===
                  plan.duration.trim().toLowerCase();

              return (
                <button
                  key={plan.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setSelectedTierId(plan.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left transition ${
                    isSelected
                      ? 'border-red-500 bg-red-500/10 ring-1 ring-red-500/40'
                      : plan.featured
                        ? 'border-amber-400/35 bg-amber-400/[0.04] hover:border-amber-400/60'
                        : 'border-white/10 bg-[#0B0E15] hover:border-white/25'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        isSelected
                          ? 'border-red-500 bg-red-500'
                          : 'border-white/30 bg-transparent'
                      }`}
                    >
                      {isSelected && (
                        <span className="h-1.5 w-1.5 rounded-full bg-white" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-white">
                          {plan.duration}
                        </span>
                        {(plan.badgeText || discountPct) && (
                          <span className="text-[11px] font-bold text-amber-300">
                            · {plan.badgeText || `−${discountPct} %`}
                          </span>
                        )}
                        {isCurrentActive && (
                          <span className="text-[11px] font-bold text-emerald-400">
                            · Actif
                          </span>
                        )}
                      </div>
                      {plan.subtitle && (
                        <p className="mt-0.5 text-xs text-slate-400">
                          {plan.subtitle}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="font-data text-sm font-extrabold text-amber-300">
                      {formatPlanPrice(plan.price, plan.currency)}
                    </p>
                    {plan.oldPrice && plan.oldPrice > plan.price && (
                      <s className="font-data block text-[11px] font-semibold text-slate-500">
                        {formatPlanPrice(plan.oldPrice, plan.currency)}
                      </s>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => openPlanModal(activeTier)}
            className="mt-4 flex w-full items-center justify-center whitespace-nowrap rounded-xl bg-red-600 px-4 py-3 text-xs font-bold text-white transition hover:bg-red-500"
          >
            {activePlanLabel
              ? `Changer pour : ${activeTier.duration} (${formatPlanPrice(activeTier.price, activeTier.currency)}) ›`
              : `${activeTier.cta?.trim() || "S'abonner"} · ${activeTier.duration} (${formatPlanPrice(activeTier.price, activeTier.currency)}) ›`}
          </button>
        </div>
      </div>

      {selectedPlan && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`Abonnement IA ${selectedPlan.duration}`}
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#11151E] p-5 text-white shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-wide text-amber-400">
                  Abonnement IA {brandName}
                </p>
                <h3 className="mt-1 text-lg font-extrabold text-white">
                  {selectedPlan.duration} ·{' '}
                  <span className="font-data text-amber-300">
                    {formatPlanPrice(selectedPlan.price, selectedPlan.currency)}
                  </span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlan(null)}
                aria-label="Fermer"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {pendingClaim ? (
              <div className="mt-4 space-y-3 rounded-2xl border border-amber-400/35 bg-amber-400/[0.06] p-4 text-center">
                <CreditCard
                  className="mx-auto h-7 w-7 text-amber-300"
                  aria-hidden="true"
                />
                <p className="text-sm font-bold text-white">
                  Finalisez votre paiement SasPay
                </p>
                <p className="text-xs leading-relaxed text-slate-300">
                  Wave, Orange Money, MTN, Moov ou carte bancaire. Dès que le paiement est validé, l&apos;analyse IA s&apos;ouvre automatiquement.
                </p>
                {pendingClaim.checkoutUrl && (
                  <a
                    href={pendingClaim.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-500"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Payer sur SasPay ›</span>
                  </a>
                )}
                <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-amber-200">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>En attente de confirmation automatique...</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCancelCheckout()}
                  className="text-xs font-semibold text-slate-400 underline hover:text-white"
                >
                  Annuler
                </button>
              </div>
            ) : (
              <>
                <ul className="mt-3.5 space-y-1.5 border-y border-white/10 py-3 text-xs text-slate-200">
                  <li className="flex items-center gap-2">
                    <Check
                      className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>Accès complet à l&apos;analyse IA &amp; tracés graphiques</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check
                      className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>Activation immédiate dès confirmation du paiement</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check
                      className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>Déconnexion automatique à la fin de l&apos;abonnement</span>
                  </li>
                </ul>

                {saspayConfigured ? (
                  <form
                    onSubmit={(e) => void handleSasPayCheckout(e)}
                    className="mt-3.5 space-y-2.5"
                  >
                    <p className="text-xs leading-relaxed text-slate-300">
                      Paiement sécurisé via <strong className="text-amber-300">SasPay</strong> (Wave, Orange Money, MTN MoMo, Moov, Carte). Activation immédiate après règlement.
                    </p>

                    <div className="space-y-2">
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Nom complet (ex : Awa Sossou)"
                        aria-label="Nom complet"
                        className="w-full rounded-xl border border-white/15 bg-[#0B0E15] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                      <input
                        type="email"
                        required
                        maxLength={120}
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="Adresse email (ex : client@exemple.com)"
                        aria-label="Adresse email"
                        className="w-full rounded-xl border border-white/15 bg-[#0B0E15] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                    </div>

                    {(submitError || rejectedReason) && (
                      <p
                        role="alert"
                        className="text-xs font-medium text-rose-300"
                      >
                        {submitError || rejectedReason}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Préparation SasPay...</span>
                        </>
                      ) : (
                        <>
                          <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Payer avec SasPay ›</span>
                        </>
                      )}
                    </button>
                  </form>
                ) : (
                  <div className="mt-3.5 space-y-3">
                    {normalizeUrl(selectedPlan.url) ? (
                      <a
                        href={normalizeUrl(selectedPlan.url)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-500"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Payer maintenant ›</span>
                      </a>
                    ) : (
                      <p className="rounded-xl border border-amber-400/25 bg-amber-400/[0.06] p-3 text-xs leading-relaxed text-slate-300">
                        Le paiement en ligne <strong className="text-amber-300">SasPay</strong> s&apos;affichera ici dès que vos secrets seront ajoutés.
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => void handleCopySummary(selectedPlan)}
                    className="font-semibold text-slate-400 hover:text-white"
                  >
                    {copiedRef ? '✓ Offre copiée' : 'Copier le résumé'}
                  </button>
                  {supportHref && (
                    <a
                      href={supportHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-emerald-300 hover:text-emerald-200"
                    >
                      <MessageCircle className="h-3 w-3" aria-hidden="true" />
                      <span>Support</span>
                    </a>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
