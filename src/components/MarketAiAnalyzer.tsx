import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  Lock,
  Minus,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  useEffect,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
} from 'react';
import {
  AnalysisChart,
  type CandleBar,
  type ChartOverlay,
  type NumericLevels,
} from './AnalysisChart';

type MarketType = 'crypto' | 'forex' | 'deriv' | 'p2p';

interface LiveQuote {
  symbol: string;
  price: string;
  change24h?: string;
  high24h?: string;
  low24h?: string;
  source: string;
}

interface MarketAnalysis {
  trend: string;
  riskLevel: string;
  summary: string;
  entryZone: string;
  targets: string;
  stopLoss: string;
  numericLevels?: NumericLevels;
  chartOverlay?: ChartOverlay;
  keyPoints: string[];
  actionPlan: string;
}

interface AnalyzeResponse {
  asset: string;
  market: MarketType;
  timeframe: string;
  liveQuote: LiveQuote | null;
  candles?: CandleBar[];
  candleInterval?: string | null;
  capturedImage?: string | null;
  analysis: MarketAnalysis;
  generatedAt: string;
}

const MARKET_PRESETS: Record<MarketType, string[]> = {
  crypto: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT'],
  forex: ['XAU/USD', 'EUR/USD', 'GBP/USD', 'US30'],
  deriv: [
    'Volatility 75',
    'Volatility 100',
    'Volatility 25 (1s)',
    'Volatility 75 (1s)',
    'Boom 1000',
    'Crash 1000',
    'Boom 500',
    'Crash 500',
    'Step Index',
    'Jump 75',
  ],
  p2p: ['USDT/FCFA', 'BTC/FCFA', 'BNB/FCFA'],
};

const TIMEFRAMES = [
  'Scalping (M5)',
  'Scalping (M15)',
  'Intraday (M30)',
  'Court terme (H1/H4)',
  'Swing (1J)',
  'Investissement (1S)',
];

function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.onload = () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string') {
        reject(new Error('Format de capture invalide.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Image corrompue ou non supportée.'));
      img.onload = () => {
        const maxSide = 1400;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export interface SubscriberAccessInfo {
  token: string;
  planLabel: string;
  expiresAt: string;
}

export type MarketAnalyzerType = MarketType;

interface MarketAiAnalyzerProps {
  subscriptionRequired?: boolean;
  adminToken?: string | null;
  subscriberInfo?: SubscriberAccessInfo | null;
  expiredNotice?: string | null;
  selectedAssetRequest?: {
    asset: string;
    market: MarketType;
    nonce: number;
  } | null;
  onSubscriberCleared?: () => void;
  onChangePlan?: () => void;
}

function formatExpirationDate(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function MarketAiAnalyzer({
  subscriptionRequired = true,
  adminToken = null,
  subscriberInfo = null,
  expiredNotice = null,
  selectedAssetRequest = null,
  onSubscriberCleared,
  onChangePlan,
}: MarketAiAnalyzerProps) {
  const [market, setMarket] = useState<MarketType>('crypto');
  const [asset, setAsset] = useState('BTC/USDT');
  const [timeframe, setTimeframe] = useState('Court terme (H1/H4)');
  const [question, setQuestion] = useState('');
  const [captureDataUrl, setCaptureDataUrl] = useState<string | null>(null);
  const [captureName, setCaptureName] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);

  const hasAiAccess =
    !subscriptionRequired || Boolean(adminToken) || Boolean(subscriberInfo);

  useEffect(() => {
    if (!hasAiAccess) {
      setResult(null);
      setError(null);
    }
  }, [hasAiAccess]);

  useEffect(() => {
    if (!selectedAssetRequest) return;
    setMarket(selectedAssetRequest.market);
    setAsset(selectedAssetRequest.asset);
    setError(null);
  }, [selectedAssetRequest]);

  const handleMarketSwitch = (next: MarketType) => {
    setMarket(next);
    setAsset(MARKET_PRESETS[next][0]);
    setError(null);
  };

  const handleCaptureFile = async (file: File) => {
    setError(null);
    try {
      const compressed = await compressImageFile(file);
      setCaptureDataUrl(compressed);
      setCaptureName(file.name || 'Capture graphique');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger cette capture.'
      );
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleCaptureFile(file);
    }
    e.target.value = '';
  };

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handleCaptureFile(file);
          break;
        }
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if ((!asset.trim() && !captureDataUrl) || loading) return;

    if (!hasAiAccess) {
      setError(
        'Abonnement IA requis : choisissez une formule ci-dessous pour débloquer l’accès.'
      );
      return;
    }

    setLoading(true);
    setError(null);

    const activeToken = adminToken || subscriberInfo?.token || null;

    try {
      const response = await fetch('/api/analyze-market', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
        },
        body: JSON.stringify({
          asset: asset.trim(),
          market,
          timeframe,
          question: question.trim(),
          imageDataUrl: captureDataUrl ?? undefined,
        }),
      });

      const payload = (await response.json()) as AnalyzeResponse & {
        error?: string;
      };

      if (response.status === 401) {
        if (subscriberInfo) {
          onSubscriberCleared?.();
        }
        throw new Error(
          payload.error ||
            'Abonnement IA requis : souscrivez à une formule ci-dessous.'
        );
      }

      if (!response.ok) {
        throw new Error(
          payload.error || "Une erreur est survenue lors de l'analyse."
        );
      }

      setResult({
        ...payload,
        capturedImage: captureDataUrl,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de contacter le service d'analyse IA."
      );
    } finally {
      setLoading(false);
    }
  };

  const renderTrendIndicator = (trend: string) => {
    const normalized = trend.toLowerCase();
    if (normalized.includes('haussi')) {
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-400">
          <TrendingUp className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{trend}</span>
        </span>
      );
    }
    if (normalized.includes('baissi')) {
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-rose-400">
          <TrendingDown className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{trend}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-200">
        <Minus className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{trend}</span>
      </span>
    );
  };

  return (
    <section
      id="analyse-ia"
      aria-label="Analyser le marché avec l'IA"
      onPaste={handlePaste}
    >
      <div className="mb-3">
        <p className="text-xs font-semibold tracking-wide text-amber-400">
          Terminal IA FXJET
        </p>
        <h2 className="font-display-serif mt-0.5 text-2xl font-bold text-white">
          Analyser le marché avec l&apos;IA
        </h2>
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#11151E] p-5">
        {!hasAiAccess ? (
          <div className="space-y-4">
            {expiredNotice && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-950/60 p-3 text-xs leading-relaxed text-rose-200"
              >
                {expiredNotice}
              </div>
            )}

            <div className="rounded-xl border border-amber-400/30 bg-amber-400/[0.05] p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Abonnement IA requis pour accéder au terminal</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                Souscrivez à un abonnement ci-dessous pour débloquer l&apos;analyse IA multi-marchés (Crypto, Forex / Or, Deriv Synthétiques, P2P CFA) et le tracé automatique des zones sur vos graphiques. L&apos;accès s&apos;active immédiatement après paiement.
              </p>

              <a
                href="#abonnements"
                className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-red-500"
              >
                Choisir un abonnement IA (dès 1 600 FCFA) ↓
              </a>
            </div>
          </div>
        ) : (
          <>
            <p className="text-sm text-slate-300">
              Choisissez un actif ou envoyez une capture de votre graphique : tendance, zone d&apos;entrée, objectifs et niveau d&apos;arrêt.
            </p>

            {/* Statut d'abonnement IA */}
            {adminToken ? (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span>Accès propriétaire actif · IA illimitée</span>
                </span>
              </div>
            ) : subscriberInfo ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span>
                    Abonnement actif ({subscriberInfo.planLabel}) · Jusqu&apos;au{' '}
                    {formatExpirationDate(subscriberInfo.expiresAt)}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (onChangePlan) {
                      onChangePlan();
                    } else {
                      document
                        .getElementById('abonnements')
                        ?.scrollIntoView({ behavior: 'smooth' });
                    }
                  }}
                  className="text-[11px] font-semibold text-amber-300 underline hover:text-white"
                >
                  Changer de plan
                </button>
              </div>
            ) : null}

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
              {/* Sélecteur de marché */}
              <div
                role="tablist"
                aria-label="Type de marché"
                className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-[#0B0E15] p-1 sm:grid-cols-4"
              >
                {(
                  [
                    { id: 'crypto', label: 'Crypto' },
                    { id: 'forex', label: 'Forex / Or' },
                    { id: 'deriv', label: 'Deriv Synth.' },
                    { id: 'p2p', label: 'P2P CFA' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={market === tab.id}
                    onClick={() => handleMarketSwitch(tab.id)}
                    className={`whitespace-nowrap rounded-lg px-2 py-2 text-xs font-bold transition ${
                      market === tab.id
                        ? 'bg-red-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Actifs rapides */}
              <div className="flex flex-wrap gap-1.5">
                {MARKET_PRESETS[market].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAsset(preset)}
                    className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                      asset.toUpperCase() === preset.toUpperCase()
                        ? 'border-amber-400/60 bg-amber-400/12 text-amber-200'
                        : 'border-white/10 bg-[#0B0E15] text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              {/* Capture du graphique */}
              <div>
                <span className="mb-1 block text-xs font-medium text-slate-400">
                  Capture du graphique (optionnel)
                </span>
                {captureDataUrl ? (
                  <div className="relative overflow-hidden rounded-xl border border-amber-400/40 bg-black/40 p-2">
                    <img
                      src={captureDataUrl}
                      alt={captureName || 'Capture de graphique'}
                      className="max-h-48 w-full rounded-lg object-contain"
                    />
                    <div className="mt-2 flex items-center justify-between gap-2 px-1">
                      <span className="truncate text-xs text-slate-300">
                        {captureName || 'Capture prête pour analyse'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCaptureDataUrl(null);
                          setCaptureName('');
                        }}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Retirer</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-white/20 bg-[#0B0E15] px-3 py-3 text-xs font-semibold text-slate-200 transition hover:border-amber-400/60 hover:bg-amber-400/5">
                    <Camera className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                    <span>
                      {market === 'deriv'
                        ? 'Envoyer ou coller une capture (Deriv MT5, Deriv Trader)'
                        : 'Envoyer ou coller une capture (TradingView, MT5, Binance)'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Actif personnalisé + Horizon */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="market-asset-input"
                    className="mb-1 block text-xs font-medium text-slate-400"
                  >
                    Actif ou paire
                  </label>
                  <input
                    id="market-asset-input"
                    type="text"
                    value={asset}
                    onChange={(e) => setAsset(e.target.value)}
                    placeholder="Ex : BTC/USDT, XAU/USD, Volatility 75..."
                    className="w-full rounded-xl border border-white/15 bg-[#0B0E15] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="market-timeframe-select"
                    className="mb-1 block text-xs font-medium text-slate-400"
                  >
                    Horizon
                  </label>
                  <select
                    id="market-timeframe-select"
                    value={timeframe}
                    onChange={(e) => setTimeframe(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#0B0E15] px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                  >
                    {TIMEFRAMES.map((tf) => (
                      <option key={tf} value={tf}>
                        {tf}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="market-question-input"
                  className="mb-1 block text-xs font-medium text-slate-400"
                >
                  Précision ou stratégie (optionnel)
                </label>
                <input
                  id="market-question-input"
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ex : Acheter maintenant ou attendre ? Cassure valide ?"
                  className="w-full rounded-xl border border-white/15 bg-[#0B0E15] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading || (!asset.trim() && !captureDataUrl)}
                className="flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Analyse en cours...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {captureDataUrl
                        ? 'Analyser la capture avec l’IA'
                        : "Lancer l'analyse IA"}
                    </span>
                  </>
                )}
              </button>
            </form>

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/50 p-3 text-xs leading-relaxed text-rose-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {result && (
              <div className="mt-5 space-y-4 border-t border-white/10 pt-4">
                {/* Cotation en direct si disponible */}
                {result.liveQuote && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                    <div>
                      <span className="font-semibold text-white">
                        {result.liveQuote.symbol}
                      </span>
                      <span className="mx-1.5 text-slate-500" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-data font-bold text-amber-300">
                        {result.liveQuote.price}
                      </span>
                      {result.liveQuote.change24h && (
                        <>
                          <span className="mx-1.5 text-slate-500" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={`font-data font-semibold ${
                              result.liveQuote.change24h.startsWith('-')
                                ? 'text-rose-400'
                                : 'text-emerald-400'
                            }`}
                          >
                            {result.liveQuote.change24h} (24h)
                          </span>
                        </>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {result.liveQuote.source}
                    </span>
                  </div>
                )}

                {/* Tendance & Risque */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Tendance :</span>
                    {renderTrendIndicator(result.analysis.trend)}
                  </div>
                  <span className="text-xs text-slate-300">
                    Risque :{' '}
                    <strong className="font-semibold text-white">
                      {result.analysis.riskLevel}
                    </strong>
                  </span>
                </div>

                {/* Graphique avec zones tracées */}
                <AnalysisChart
                  symbol={result.liveQuote?.symbol || result.asset}
                  interval={result.candleInterval ?? null}
                  candles={result.candles ?? []}
                  levels={result.analysis.numericLevels}
                  capturedImage={result.capturedImage}
                  overlay={result.analysis.chartOverlay}
                />

                {/* Synthèse */}
                <p className="text-sm leading-relaxed text-slate-200">
                  {result.analysis.summary}
                </p>

                {/* Niveaux clés */}
                <div className="grid grid-cols-1 gap-3 border-y border-white/10 py-3 sm:grid-cols-3">
                  <div>
                    <p className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">
                      Zone d&apos;achat / Entrée
                    </p>
                    <p className="font-data mt-1 text-sm font-bold text-emerald-300">
                      {result.analysis.entryZone}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">
                      Objectifs (TP)
                    </p>
                    <p className="font-data mt-1 text-sm font-bold text-amber-300">
                      {result.analysis.targets}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">
                      Où s&apos;arrêter (SL)
                    </p>
                    <p className="font-data mt-1 text-sm font-bold text-rose-300">
                      {result.analysis.stopLoss}
                    </p>
                  </div>
                </div>

                {/* Points clés */}
                {result.analysis.keyPoints.length > 0 && (
                  <div>
                    <p className="text-xs font-bold text-amber-400 uppercase">
                      Points clés
                    </p>
                    <ul className="mt-1.5 space-y-1 text-sm text-slate-300">
                      {result.analysis.keyPoints.map((point, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-red-400" aria-hidden="true">
                            •
                          </span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Plan d'action */}
                <div>
                  <p className="text-xs font-bold text-amber-400 uppercase">
                    Plan d&apos;action
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-200">
                    {result.analysis.actionPlan}
                  </p>
                </div>

                <p className="text-[11px] leading-relaxed text-slate-500">
                  Information éducative générée par IA — ne constitue pas un conseil en investissement. Gérez toujours votre risque.
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
