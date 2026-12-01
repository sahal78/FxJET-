import {
  CheckCircle2,
  Clock,
  Lock,
  LogOut,
  MessageCircle,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AdminAuthModal } from './components/AdminAuthModal';
import { FaqAccordion } from './components/FaqAccordion';
import {
  FormationCheckoutModal,
  type FormationAccessResult,
  type FormationItem,
} from './components/FormationCheckoutModal';
import {
  MarketAiAnalyzer,
  type SubscriberAccessInfo,
} from './components/MarketAiAnalyzer';
import { PageItemCard } from './components/PageItemCard';
import { BrandMark, VerifiedBadge } from './components/PlatformIcon';
import { ProfileEditorDrawer } from './components/ProfileEditorDrawer';
import { PromoCountdown } from './components/PromoCountdown';
import { ReviewsCarousel } from './components/ReviewsCarousel';
import { SubscriptionsSection } from './components/SubscriptionsSection';
import {
  DEFAULT_PROFILE,
  normalizeUrl,
  type LinkPageData,
} from './data/defaultProfile';

function formatRemainingDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}j ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
  return `${mins}m ${secs}s`;
}

export default function App() {
  const [profile, setProfile] = useState<LinkPageData>(DEFAULT_PROFILE);
  const [adminConfigured, setAdminConfigured] = useState(false);
  const [saspayConfigured, setSaspayConfigured] = useState(false);
  // Bearer tokens held strictly in memory (never localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [subscriberInfo, setSubscriberInfo] =
    useState<SubscriberAccessInfo | null>(null);
  const [selectedFormation, setSelectedFormation] =
    useState<FormationItem | null>(null);
  const [formationAccessResult, setFormationAccessResult] =
    useState<FormationAccessResult | null>(null);
  const [expiredNotice, setExpiredNotice] = useState<string | null>(null);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [copied, setCopied] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const saveTimerRef = useRef<number | null>(null);

  const activeToken = adminToken || subscriberInfo?.token || null;

  useEffect(() => {
    let active = true;
    fetch('/api/site', {
      headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
          (
          payload: {
            profile?: LinkPageData;
            adminConfigured?: boolean;
            saspayConfigured?: boolean;
          } | null
        ) => {
          if (!active || !payload) return;
          if (payload.profile) {
            setProfile(payload.profile);
          }
          if (typeof payload.adminConfigured === 'boolean') {
            setAdminConfigured(payload.adminConfigured);
          }
          if (typeof payload.saspayConfigured === 'boolean') {
            setSaspayConfigured(payload.saspayConfigured);
          }
        }
      )
      .catch(() => {
        // Keep default profile if offline
      });

    return () => {
      active = false;
    };
  }, [activeToken]);

  // Verify ?saspay_request= return URL server-to-server (never trust redirect alone)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const saspayRequestId = params.get('saspay_request')?.trim();
    if (!saspayRequestId) return;

    let active = true;
    let attempts = 0;

    const cleanUrl = () => {
      params.delete('saspay_request');
      const qs = params.toString();
      const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    };

    const verifyReturn = async () => {
      if (!active || attempts >= 8) {
        cleanUrl();
        return;
      }
      attempts += 1;
      try {
        const res = await fetch(
          `/api/payments/${encodeURIComponent(saspayRequestId)}/claim`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({}),
          }
        );
        if (!res.ok) {
          cleanUrl();
          return;
        }
        const payload = (await res.json()) as {
          status?: string;
          kind?: string;
          token?: string;
          planLabel?: string;
          expiresAt?: string;
          formationTitle?: string;
          accessUrl?: string | null;
          accessMessage?: string | null;
        };
        if (!active) return;
        if (payload.status === 'approved') {
          if (payload.kind === 'formation') {
            setSelectedFormation(null);
            setFormationAccessResult({
              formationTitle: payload.formationTitle || 'Formation',
              accessUrl: payload.accessUrl ?? null,
              accessMessage: payload.accessMessage ?? null,
            });
            cleanUrl();
            return;
          }
          if (payload.token && payload.expiresAt) {
            setExpiredNotice(null);
            setSubscriberInfo({
              token: payload.token,
              planLabel: payload.planLabel || 'Abonnement IA',
              expiresAt: payload.expiresAt,
            });
            cleanUrl();
            return;
          }
        }
        if (payload.status === 'rejected' || payload.status === 'expired') {
          cleanUrl();
          return;
        }
        window.setTimeout(() => {
          void verifyReturn();
        }, 2500);
      } catch {
        cleanUrl();
      }
    };

    void verifyReturn();
    return () => {
      active = false;
    };
  }, []);

  const disconnectExpiredSubscriber = useCallback((message: string) => {
    setSubscriberInfo(null);
    setRemainingMs(null);
    setExpiredNotice(message);
  }, []);

  // Live expiration timer & periodic server verification -> automatic disconnect
  useEffect(() => {
    if (!subscriberInfo) {
      setRemainingMs(null);
      return;
    }

    const expiryTs = Date.parse(subscriberInfo.expiresAt);
    if (Number.isNaN(expiryTs) || expiryTs <= Date.now()) {
      disconnectExpiredSubscriber(
        'Votre abonnement est terminé. Vous avez été déconnecté automatiquement.'
      );
      return;
    }

    setRemainingMs(expiryTs - Date.now());

    const tickTimer = window.setInterval(() => {
      const left = expiryTs - Date.now();
      if (left <= 0) {
        disconnectExpiredSubscriber(
          'Votre abonnement est terminé. Vous avez été déconnecté automatiquement.'
        );
      } else {
        setRemainingMs(left);
      }
    }, 1000);

    const exactTimeout = window.setTimeout(() => {
      disconnectExpiredSubscriber(
        'Votre abonnement est terminé. Vous avez été déconnecté automatiquement.'
      );
    }, Math.min(expiryTs - Date.now(), 2147483000));

    const verifySession = async () => {
      try {
        const res = await fetch('/api/subscriber/session', {
          headers: { Authorization: `Bearer ${subscriberInfo.token}` },
        });
        if (res.status === 401) {
          const body = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          disconnectExpiredSubscriber(
            body.error ||
              'Votre abonnement est arrivé à expiration. Vous avez été déconnecté automatiquement.'
          );
        }
      } catch {
        // Ignore transient network errors
      }
    };

    const pollTimer = window.setInterval(() => {
      void verifySession();
    }, 20000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void verifySession();
      }
    };
    window.addEventListener('focus', onVisibility);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(tickTimer);
      window.clearTimeout(exactTimeout);
      window.clearInterval(pollTimer);
      window.removeEventListener('focus', onVisibility);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [subscriberInfo, disconnectExpiredSubscriber]);

  useEffect(() => {
    document.title = profile.name || 'FXJET';
  }, [profile.name]);

  useEffect(() => {
    setAvatarError(false);
  }, [profile.avatar]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const persistProfileToServer = async (
    next: LinkPageData,
    token: string
  ) => {
    setSaveStatus('saving');
    setSaveError(null);
    try {
      const response = await fetch('/api/site', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ profile: next }),
      });

      const payload = (await response.json()) as {
        profile?: LinkPageData;
        error?: string;
      };

      if (response.status === 401) {
        setAdminToken(null);
        setEditorOpen(false);
        setAuthModalOpen(true);
        setSaveStatus('error');
        setSaveError('Session expirée. Veuillez vous reconnecter.');
        return;
      }

      if (!response.ok) {
        throw new Error(payload.error || 'Échec de la sauvegarde.');
      }

      setSaveStatus('saved');
    } catch (err) {
      setSaveStatus('error');
      setSaveError(
        err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.'
      );
    }
  };

  const handleProfileChange = (next: LinkPageData) => {
    setProfile(next);
    if (!adminToken) return;

    setSaveStatus('saving');
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void persistProfileToServer(next, adminToken);
    }, 450);
  };

  const handleReset = async () => {
    if (!adminToken) return;
    setSaveStatus('saving');
    setSaveError(null);
    try {
      const response = await fetch('/api/site/reset', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      });
      const payload = (await response.json()) as {
        profile?: LinkPageData;
        error?: string;
      };
      if (response.status === 401) {
        setAdminToken(null);
        setEditorOpen(false);
        setAuthModalOpen(true);
        return;
      }
      if (!response.ok || !payload.profile) {
        throw new Error(payload.error || 'Impossible de réinitialiser.');
      }
      setProfile(payload.profile);
      setSaveStatus('saved');
    } catch (err) {
      setSaveStatus('error');
      setSaveError(
        err instanceof Error ? err.message : 'Erreur de réinitialisation.'
      );
    }
  };

  const handleAuthSuccess = (token: string) => {
    setAdminToken(token);
    setAdminConfigured(true);
    setAuthModalOpen(false);
    setEditorOpen(true);
  };

  const handleLock = () => {
    setAdminToken(null);
    setEditorOpen(false);
    setSaveStatus('idle');
  };

  const handleShare = async () => {
    const shareUrl = window.location.href.split('?')[0];
    try {
      if (navigator.share) {
        await navigator.share({ title: profile.name, url: shareUrl });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        // Ignore clipboard denial
      }
    }
  };

  const handleActivateSubscriber = (info: SubscriberAccessInfo) => {
    setExpiredNotice(null);
    setSubscriberInfo(info);
    window.setTimeout(() => {
      document
        .getElementById('analyse-ia')
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 80);
  };

  // Place reviews right after the last formation card, matching the reference layout
  const reviewsInsertIndex = useMemo(() => {
    if (!profile.reviews.length) return -1;
    return profile.items.reduce(
      (lastIdx, item, idx) => (item.kind === 'formation' ? idx + 1 : lastIdx),
      0
    );
  }, [profile.items, profile.reviews.length]);

  const supportHref = normalizeUrl(profile.supportUrl);
  const brandHref = normalizeUrl(profile.brandUrl);
  const validHighlights = (profile.highlights ?? []).filter((h) => h.trim());

  return (
    <div className="min-h-dvh bg-[radial-gradient(circle_at_50%_0,#3a2a08,#0b0b0f_60%)] px-4 py-10 text-white">
      <main className="mx-auto w-full max-w-md">
        <header className="text-center">
          {profile.avatar && !avatarError ? (
            <img
              src={profile.avatar}
              alt={profile.name}
              referrerPolicy="no-referrer"
              onError={() => setAvatarError(true)}
              className="mx-auto h-24 w-24 rounded-full object-cover ring-[3px] ring-amber-400 ring-offset-4 ring-offset-[#1a1408]"
            />
          ) : (
            <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-white/10 text-3xl font-bold ring-[3px] ring-amber-400 ring-offset-4 ring-offset-[#1a1408]">
              {profile.name.slice(0, 1).toUpperCase()}
            </div>
          )}

          <h1 className="mt-4 flex items-center justify-center gap-1.5 text-2xl font-extrabold tracking-tight text-white">
            <span>{profile.name}</span>
            {profile.verified && <VerifiedBadge className="h-6 w-6" />}
          </h1>

          {profile.bio && (
            <p className="mt-1.5 text-sm whitespace-pre-line text-slate-300">
              {profile.bio}
            </p>
          )}

          {validHighlights.length > 0 && (
            <ul className="mt-4 flex flex-wrap justify-center gap-2">
              {validHighlights.map((highlight, idx) => (
                <li
                  key={`${highlight}-${idx}`}
                  className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-xs font-semibold text-amber-100"
                >
                  {highlight}
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            onClick={() => void handleShare()}
            className="mt-4 whitespace-nowrap rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {copied ? '✓ Lien copié' : 'Partager ma page'}
          </button>
        </header>

        {subscriberInfo && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-100">
            <div className="flex items-center gap-2">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
              <div>
                <p className="font-bold text-white">
                  Abonnement actif · {subscriberInfo.planLabel}
                </p>
                {remainingMs !== null && (
                  <p className="flex items-center gap-1 tabular-nums text-[11px] text-emerald-200">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span>Expire dans {formatRemainingDuration(remainingMs)}</span>
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubscriberInfo(null)}
              className="whitespace-nowrap rounded-lg border border-white/15 bg-black/30 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
            >
              Déconnexion
            </button>
          </div>
        )}

        <div className="mt-8">
          <MarketAiAnalyzer
            subscriptionRequired={profile.aiSubscriptionRequired ?? true}
            adminToken={adminToken}
            subscriberInfo={subscriberInfo}
            expiredNotice={expiredNotice}
            onSubscriberCleared={() =>
              disconnectExpiredSubscriber(
                'Votre session abonnement a expiré. Renouvelez votre abonnement ci-dessous.'
              )
            }
            onChangePlan={() => {
              document
                .getElementById('abonnements')
                ?.scrollIntoView({ behavior: 'smooth' });
            }}
          />
        </div>

        <div className="mt-6">
          <SubscriptionsSection
            plans={profile.plans ?? []}
            brandName={profile.brandName || 'FXJET'}
            supportUrl={profile.supportUrl}
            saspayConfigured={saspayConfigured}
            activePlanLabel={subscriberInfo?.planLabel ?? null}
            onSubscriberActivated={handleActivateSubscriber}
          />
        </div>

        <PromoCountdown items={profile.items} />

        <div className="mt-6 space-y-4">
          {profile.items.map((item, idx) => (
            <Fragment key={item.id}>
              {idx === reviewsInsertIndex && (
                <ReviewsCarousel list={profile.reviews} />
              )}
              <PageItemCard
                item={item}
                onBuyFormation={(formation) => {
                  setFormationAccessResult(null);
                  setSelectedFormation(formation);
                }}
              />
            </Fragment>
          ))}
          {reviewsInsertIndex === profile.items.length && (
            <ReviewsCarousel list={profile.reviews} />
          )}
        </div>

        <FaqAccordion list={profile.faq} />

        {profile.brandName && (
          <footer className="mt-12 flex items-center justify-center gap-2 text-xs text-slate-400">
            <span>Propulsé par</span>
            {brandHref ? (
              <a
                href={brandHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-bold text-amber-300 hover:underline"
              >
                <BrandMark className="h-4 w-4 rounded-sm" />
                <span>{profile.brandName}</span>
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                <BrandMark className="h-4 w-4 rounded-sm" />
                <span>{profile.brandName}</span>
              </span>
            )}
          </footer>
        )}
      </main>

      <div className="fixed right-5 bottom-5 z-40 flex items-center gap-2.5">
        {adminToken ? (
          <>
            <button
              type="button"
              onClick={() => setEditorOpen(true)}
              aria-label="Personnaliser cette page"
              className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full border border-amber-400/40 bg-[#17171c]/95 px-4 text-xs font-bold text-amber-300 shadow-lg shadow-black/40 backdrop-blur-sm transition hover:border-amber-400 hover:bg-[#1f1f26]"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Personnaliser</span>
            </button>
            <button
              type="button"
              onClick={handleLock}
              aria-label="Verrouiller l'accès propriétaire"
              title="Verrouiller"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-[#17171c]/95 text-slate-300 shadow-lg shadow-black/40 backdrop-blur-sm transition hover:border-white/30 hover:text-white"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            aria-label="Accès propriétaire"
            title="Accès propriétaire"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#17171c]/80 text-slate-400 shadow-lg shadow-black/30 backdrop-blur-sm transition hover:border-amber-400/40 hover:text-amber-300"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        {supportHref && (
          <a
            href={supportHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Contacter sur WhatsApp"
            title="Contacter sur WhatsApp"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0f766e] text-white shadow-lg shadow-black/30 ring-2 ring-white/80 transition hover:bg-[#115e59]"
          >
            <MessageCircle className="h-6 w-6" aria-hidden="true" />
          </a>
        )}
      </div>

      <AdminAuthModal
        open={authModalOpen}
        configured={adminConfigured}
        onSuccess={handleAuthSuccess}
        onClose={() => setAuthModalOpen(false)}
      />

      {adminToken && (
        <ProfileEditorDrawer
          open={editorOpen}
          data={profile}
          adminToken={adminToken}
          saspayConfigured={saspayConfigured}
          saveStatus={saveStatus}
          saveError={saveError}
          onChange={handleProfileChange}
          onReset={() => void handleReset()}
          onClose={() => setEditorOpen(false)}
        />
      )}

      <FormationCheckoutModal
        formation={selectedFormation}
        accessResult={formationAccessResult}
        brandName={profile.brandName || 'FXJET'}
        saspayConfigured={saspayConfigured}
        supportUrl={profile.supportUrl}
        onAccessGranted={(result) => {
          setSelectedFormation(null);
          setFormationAccessResult(result);
        }}
        onClose={() => {
          setSelectedFormation(null);
          setFormationAccessResult(null);
        }}
      />
    </div>
  );
}
