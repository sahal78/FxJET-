import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  GraduationCap,
  Loader2,
  MessageCircle,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  normalizeUrl,
  type PageItem,
} from '../data/defaultProfile';

export type FormationItem = Extract<PageItem, { kind: 'formation' }>;

export interface FormationAccessResult {
  formationTitle: string;
  accessUrl: string | null;
  accessMessage: string | null;
}

function formatPrice(price?: number, currency?: string): string {
  if (!price) return '';
  return `${price.toLocaleString('fr-FR')} ${currency?.trim() || 'FCFA'}`;
}

export function FormationCheckoutModal({
  formation,
  accessResult,
  brandName = 'FXJET',
  saspayConfigured = false,
  supportUrl,
  onAccessGranted,
  onClose,
}: {
  formation: FormationItem | null;
  accessResult: FormationAccessResult | null;
  brandName?: string;
  saspayConfigured?: boolean;
  supportUrl?: string;
  onAccessGranted: (result: FormationAccessResult) => void;
  onClose: () => void;
}) {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [rejectedReason, setRejectedReason] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [pendingClaim, setPendingClaim] = useState<{
    requestId: string;
    claimSecret: string;
    formationTitle: string;
    checkoutUrl: string;
  } | null>(null);

  useEffect(() => {
    setSubmitError(null);
    setRejectedReason(null);
    setPendingClaim(null);
    setCopiedLink(false);
  }, [formation?.id]);

  useEffect(() => {
    if (!pendingClaim || !formation) return;
    let active = true;

    const checkClaim = async () => {
      try {
        const res = await fetch(
          `/api/payments/${encodeURIComponent(pendingClaim.requestId)}/claim`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ claimSecret: pendingClaim.claimSecret }),
          }
        );
        const payload = (await res.json()) as {
          status?: string;
          kind?: string;
          formationTitle?: string;
          accessUrl?: string | null;
          accessMessage?: string | null;
          error?: string;
        };
        if (!active) return;

        if (payload.status === 'approved' && payload.kind === 'formation') {
          setPendingClaim(null);
          onAccessGranted({
            formationTitle:
              payload.formationTitle || pendingClaim.formationTitle,
            accessUrl: payload.accessUrl ?? null,
            accessMessage: payload.accessMessage ?? null,
          });
          return;
        }
        if (payload.status === 'rejected' || payload.status === 'expired') {
          setPendingClaim(null);
          setRejectedReason(
            payload.error || 'Le paiement n’a pas abouti ou a été annulé.'
          );
        }
      } catch {
        // Retry on next interval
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
  }, [pendingClaim, formation, onAccessGranted]);

  if (!formation && !accessResult) return null;

  const supportHref = normalizeUrl(supportUrl);

  const handleSasPayCheckout = async (e: FormEvent) => {
    e.preventDefault();
    if (!formation || submitting) return;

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
          formationId: formation.id,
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
        formationTitle: payload.planLabel || formation.title,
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

  const handleCopyAccessUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={
        accessResult
          ? `Accès à ${accessResult.formationTitle}`
          : `Inscription à ${formation?.title}`
      }
    >
      <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#121218] p-5 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-black tracking-[0.16em] text-amber-300 uppercase">
              Formation {brandName}
            </p>
            <h3 className="mt-1 text-base font-extrabold leading-snug text-white">
              {accessResult ? accessResult.formationTitle : formation?.title}
            </h3>
            {!accessResult && formation?.price && (
              <p className="mt-0.5 tabular-nums text-sm font-extrabold text-amber-300">
                {formatPrice(formation.price, formation.currency)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {accessResult ? (
          <div className="mt-4 space-y-3 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4">
            <div className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <p className="text-sm font-extrabold text-white">
                Paiement confirmé !
              </p>
            </div>

            {accessResult.accessMessage && (
              <p className="text-xs leading-relaxed whitespace-pre-line text-slate-200">
                {accessResult.accessMessage}
              </p>
            )}

            {accessResult.accessUrl ? (
              <div className="space-y-2 pt-1">
                <a
                  href={accessResult.accessUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-amber-400 px-4 py-2.5 text-xs font-bold text-black hover:bg-amber-300"
                >
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                  <span>Accéder à ma formation ›</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyAccessUrl(accessResult.accessUrl!)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-black/35 px-3 py-2 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                      <span>Lien copié !</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copier le lien de la formation</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-amber-200">
                Votre inscription est validée. Contactez le support sur WhatsApp pour recevoir votre accès personnel.
              </p>
            )}

            {supportHref && (
              <a
                href={supportHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 pt-1 text-xs font-semibold text-emerald-300 hover:text-emerald-200"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Support WhatsApp</span>
              </a>
            )}
          </div>
        ) : pendingClaim ? (
          <div className="mt-4 space-y-3 rounded-2xl border border-amber-400/35 bg-amber-400/[0.06] p-4 text-center">
            <CreditCard
              className="mx-auto h-7 w-7 text-amber-300"
              aria-hidden="true"
            />
            <p className="text-sm font-bold text-white">
              Finalisez votre paiement SasPay
            </p>
            <p className="text-xs leading-relaxed text-slate-300">
              Wave, Orange Money, MTN, Moov ou carte bancaire. Dès que le paiement est validé, vous recevez votre lien de formation ici.
            </p>
            <a
              href={pendingClaim.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-amber-400 px-4 py-2.5 text-xs font-bold text-black hover:bg-amber-300"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Payer sur SasPay ›</span>
            </a>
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
                <span>Accès complet à la formation après paiement</span>
              </li>
              <li className="flex items-center gap-2">
                <Check
                  className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <span>Lien de formation envoyé automatiquement ici dès validation</span>
              </li>
            </ul>

            {saspayConfigured ? (
              <form
                onSubmit={(e) => void handleSasPayCheckout(e)}
                className="mt-3.5 space-y-2.5"
              >
                <p className="text-xs leading-relaxed text-slate-300">
                  Paiement sécurisé via <strong className="text-amber-300">SasPay</strong> (Wave, Orange Money, MTN MoMo, Moov, Carte).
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
                    className="w-full rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <input
                    type="email"
                    required
                    maxLength={120}
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="Adresse email (ex : client@exemple.com)"
                    aria-label="Adresse email"
                    className="w-full rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                {(submitError || rejectedReason) && (
                  <p role="alert" className="text-xs font-medium text-rose-300">
                    {submitError || rejectedReason}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-amber-400 px-4 py-2.5 text-xs font-bold text-black hover:bg-amber-300 disabled:opacity-60"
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
              <div className="mt-3.5 space-y-2.5">
                <p className="rounded-xl border border-amber-400/25 bg-amber-400/[0.06] p-3 text-xs leading-relaxed text-slate-300">
                  Le paiement en ligne <strong className="text-amber-300">SasPay</strong> pour cette formation sera disponible dès que les secrets SasPay seront activés.
                </p>
                {supportHref && (
                  <a
                    href={supportHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex w-full items-center justify-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Contacter sur WhatsApp</span>
                  </a>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
