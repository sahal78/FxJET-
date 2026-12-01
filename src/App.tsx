import {
  CheckCircle2,
  Clock,
  Lock,
  LogOut,
  MessageCircle,
  Share2,
  SlidersHorizontal,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import heroVisual from './assets/images/fxjet_red_hero_1796122489700.jpg';
import { AdminAuthModal } from './components/AdminAuthModal';
import { FaqAccordion } from './components/FaqAccordion';
import {
  FormationCheckoutModal,
  type FormationAccessResult,
  type FormationItem,
} from './components/FormationCheckoutModal';
import {
  MarketAiAnalyzer,
  type MarketAnalyzerType,
  type SubscriberAccessInfo,
} from './components/MarketAiAnalyzer';
import { MarketWatchPanel } from './components/MarketWatchPanel';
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
  const [selectedAssetRequest, setSelectedAssetRequest] = useState<{
    asset: string;
    market: MarketAnalyzerType;
    nonce: number;
  } | null>(null);
  const [expiredNotice, setExpiredNotice] = useState<string | null>(null);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [copied, setCopied] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [heroImgError, setHeroImgError] = useState(false);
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

  const handleSelectMarketWatchAsset = useCallback(
    (asset: string, market: MarketAnalyzerType) => {
      setSelectedAssetRequest({ asset, market, nonce: Date.now() });
      document
        .getElementById('analyse-ia')
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    []
  );

  const formationItems = useMemo(
    () =>
      profile.items.filter(
        (item): item is FormationItem => item.kind === 'formation'
      ),
    [profile.items]
  );

  const linkItems = useMemo(
    () => profile.items.filter((item) => item.kind === 'link'),
    [profile.items]
  );

  const formationSectionTitle = useMemo(() => {
    const firstTitle = profile.items.find((item) => item.kind === 'title');
    return firstTitle?.title || 'Formations & Académie';
  }, [profile.items]);

  const supportHref = normalizeUrl(profile.supportUrl);
  const brandHref = normalizeUrl(profile.brandUrl);
  const validHighlights = (profile.highlights ?? [])
    .map((h) => h.trim())
    .filter(Boolean);

  return (
    <div
      id="top"
      className="min-h-dvh bg-[radial-gradient(circle_at_80%_0%,rgba(220,38,38,0.11),transparent_44%),radial-gradient(circle_at_15%_10%,rgba(148,163,184,0.07),transparent_38%),#090B10] text-white"
    >
      {/* Top Bar : 3 zones strictes */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090B10]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <a
            href="#top"
            className="font-display-serif shrink-0 whitespace-nowrap text-xl font-bold tracking-tight text-white"
          >
            {profile.brandName || 'FXJET'}
          </a>

          <nav
            aria-label="Navigation principale"
            className="hidden items-center gap-6 text-xs font-semibold text-slate-300 md:flex"
          >
            <a
              href="#marches"
              className="whitespace-nowrap transition hover:text-amber-300"
            >
              Marchés
            </a>
            <a
              href="#analyse-ia"
              className="whitespace-nowrap transition hover:text-amber-300"
            >
              Analyse IA
            </a>
            <a
              href="#abonnements"
              className="whitespace-nowrap transition hover:text-amber-300"
            >
              Abonnements
            </a>
            <a
              href="#formations"
              className="whitespace-nowrap transition hover:text-amber-300"
            >
              Formations
            </a>
            <a
              href="#faq"
              className="whitespace-nowrap transition hover:text-amber-300"
            >
              FAQ
            </a>
          </nav>

          <a
            href="#analyse-ia"
            className="shrink-0 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-red-500"
          >
            Accéder à l&apos;IA →
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Hero Split */}
        <section className="grid grid-cols-1 items-stretch gap-8 pt-8 pb-10 lg:grid-cols-12 lg:pt-12 lg:pb-12">
          <div className="flex flex-col justify-center lg:col-span-6">
            <div className="flex items-center gap-3">
              {profile.avatar && !avatarError ? (
                <img
                  src={profile.avatar}
                  alt={profile.name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarError(true)}
                  className="h-11 w-11 rounded-full object-cover ring-2 ring-amber-400/65"
                />
              ) : (
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-400/15 text-base font-bold text-amber-300 ring-2 ring-amber-400/65">
                  {profile.name.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold text-white">
                  {profile.name}
                </span>
                {profile.verified && <VerifiedBadge className="h-4 w-4" />}
              </div>
            </div>

            <h1 className="font-display-serif mt-5 text-[clamp(2.2rem,4.3vw,3.5rem)] leading-[1.08] font-bold tracking-tight text-balance text-white">
              Maîtrisez les Marchés{' '}
              <span className="text-red-500">
                Forex, Crypto &amp; Deriv
              </span>
            </h1>

            {profile.bio && (
              <p className="mt-4 max-w-xl text-sm leading-relaxed whitespace-pre-line text-slate-300 sm:text-base">
                {profile.bio}
              </p>
            )}

            {validHighlights.length > 0 && (
              <p className="mt-4 text-xs font-medium tracking-wide text-amber-300/90">
                {validHighlights.join(' · ')}
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-5">
              <a
                href="#analyse-ia"
                className="inline-flex items-center justify-center whitespace-nowrap rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-red-500"
              >
                Lancer l&apos;Analyse IA →
              </a>
              <button
                type="button"
                onClick={() => void handleShare()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-slate-300 transition hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copied ? '✓ Lien copié' : 'Partager la vitrine'}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[260px] overflow-hidden rounded-2xl border border-white/15 bg-[#11151E] lg:min-h-[380px]">
              {!heroImgError ? (
                <img
                  src={heroVisual}
                  alt="Marchés financiers mondiaux et graphiques en chandelier"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full min-h-[260px] w-full items-center justify-center bg-gradient-to-br from-[#1b2232] via-[#11151E] to-[#090B10]" />
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090B10]/90 via-transparent to-transparent"
              />
              <div className="absolute right-4 bottom-4 left-4 flex items-center justify-between gap-3">
                <p className="text-xs font-semibold text-slate-200">
                  Analyse IA · Graphiques &amp; Formations
                </p>
                <span className="font-data text-xs font-bold text-amber-300">
                  Crypto · Forex · Deriv · P2P
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Statut d'abonnement actif */}
        {subscriberInfo && (
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100">
            <div className="flex items-center gap-2.5">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
              <div>
                <p className="font-bold text-white">
                  Abonnement actif · {subscriberInfo.planLabel}
                </p>
                {remainingMs !== null && (
                  <p className="font-data flex items-center gap-1 text-[11px] text-emerald-200">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span>
                      Expire dans {formatRemainingDuration(remainingMs)}
                    </span>
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubscriberInfo(null)}
              className="whitespace-nowrap rounded-lg border border-white/15 bg-[#0B0E15] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
            >
              Déconnexion
            </button>
          </div>
        )}

        {/* Terminal Marchés & Analyse IA */}
        <section className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <MarketWatchPanel onSelectAsset={handleSelectMarketWatchAsset} />
          </div>
          <div className="lg:col-span-7">
            <MarketAiAnalyzer
              subscriptionRequired={profile.aiSubscriptionRequired ?? true}
              adminToken={adminToken}
              subscriberInfo={subscriberInfo}
              expiredNotice={expiredNotice}
              selectedAssetRequest={selectedAssetRequest}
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
        </section>

        {/* Abonnements IA */}
        <div className="mt-16 border-t border-white/10 pt-14">
          <SubscriptionsSection
            plans={profile.plans ?? []}
            brandName={profile.brandName || 'FXJET'}
            supportUrl={profile.supportUrl}
            saspayConfigured={saspayConfigured}
            activePlanLabel={subscriberInfo?.planLabel ?? null}
            onSubscriberActivated={handleActivateSubscriber}
          />
        </div>

        {/* Formations & Liens */}
        {(formationItems.length > 0 || linkItems.length > 0) && (
          <section
            id="formations"
            aria-label="Formations et ressources"
            className="mt-16 border-t border-white/10 pt-14"
          >
            <div className="mb-6">
              <p className="text-xs font-semibold tracking-wide text-amber-400">
                Programme &amp; Accès immédiat SasPay
              </p>
              <h2 className="font-display-serif mt-0.5 text-3xl font-bold text-white">
                {formationSectionTitle}
              </h2>
            </div>

            <PromoCountdown items={profile.items} />

            {formationItems.length > 0 && (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {formationItems.map((item) => (
                  <PageItemCard
                    key={item.id}
                    item={item}
                    onBuyFormation={(formation) => {
                      setFormationAccessResult(null);
                      setSelectedFormation(formation);
                    }}
                  />
                ))}
              </div>
            )}

            {linkItems.length > 0 && (
              <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                {linkItems.map((item) => (
                  <PageItemCard key={item.id} item={item} />
                ))}
              </div>
            )}
          </section>
        )}

        {/* Avis Clients */}
        {profile.reviews.length > 0 && (
          <div className="mt-16 border-t border-white/10 pt-14">
            <ReviewsCarousel list={profile.reviews} />
          </div>
        )}

        {/* FAQ */}
        {profile.faq.length > 0 && (
          <div className="mt-16 border-t border-white/10 pt-14">
            <div className="max-w-3xl">
              <FaqAccordion list={profile.faq} />
            </div>
          </div>
        )}

        {/* Footer */}
        {profile.brandName && (
          <footer className="mt-16 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 py-8 text-xs text-slate-400">
            <span className="font-display-serif text-sm font-bold text-white">
              {profile.brandName}
            </span>
            <div className="flex items-center gap-2">
              <span>Propulsé par</span>
              {brandHref ? (
                <a
                  href={brandHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-bold text-slate-200 hover:text-amber-300"
                >
                  <BrandMark className="h-4 w-4 rounded-sm" />
                  <span>{profile.brandName}</span>
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                  <BrandMark className="h-4 w-4 rounded-sm" />
                  <span>{profile.brandName}</span>
                </span>
              )}
            </div>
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
              className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full border border-amber-400/40 bg-[#11151E]/95 px-4 text-xs font-bold text-amber-300 shadow-lg shadow-black/40 backdrop-blur-sm transition hover:border-amber-400 hover:bg-[#19202e]"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Personnaliser</span>
            </button>
            <button
              type="button"
              onClick={handleLock}
              aria-label="Verrouiller l'accès propriétaire"
              title="Verrouiller"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-[#11151E]/95 text-slate-300 shadow-lg shadow-black/40 backdrop-blur-sm transition hover:border-white/30 hover:text-white"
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
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#11151E]/90 text-slate-400 shadow-lg shadow-black/30 backdrop-blur-sm transition hover:border-amber-400/50 hover:text-amber-300"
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
            className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg shadow-black/30 transition hover:bg-emerald-500"
          >
            <MessageCircle className="h-5 w-5" aria-hidden="true" />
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
