import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

export interface MarketWatchQuote {
  symbol: string;
  market: 'crypto' | 'forex' | 'p2p';
  price: string;
  change24h?: string;
  source: string;
}

interface MarketWatchPanelProps {
  onSelectAsset?: (asset: string, market: 'crypto' | 'forex' | 'p2p') => void;
}

export function MarketWatchPanel({ onSelectAsset }: MarketWatchPanelProps) {
  const [quotes, setQuotes] = useState<MarketWatchQuote[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadQuotes = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch('/api/market-watch');
      if (!res.ok) return;
      const payload = (await res.json()) as {
        updatedAt?: string;
        quotes?: MarketWatchQuote[];
      };
      if (Array.isArray(payload.quotes)) {
        setQuotes(payload.quotes);
      }
      if (payload.updatedAt) {
        setUpdatedAt(payload.updatedAt);
      }
    } catch {
      // Keep previous quotes on transient error
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadQuotes(false);
    const timer = window.setInterval(() => {
      void loadQuotes(false);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [loadQuotes]);

  const formattedTime = updatedAt
    ? new Date(updatedAt).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const handleRowClick = (q: MarketWatchQuote) => {
    if (!onSelectAsset) return;
    const analyzerAsset = q.symbol === 'USDT/XOF' ? 'USDT/FCFA' : q.symbol;
    onSelectAsset(analyzerAsset, q.market);
  };

  return (
    <section id="marches" aria-label="Cotations en direct">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <div>
          <p className="text-xs font-semibold tracking-wide text-amber-400">
            Flux temps réel
          </p>
          <h2 className="font-display-serif mt-0.5 text-2xl font-bold text-white">
            Market Watch
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void loadQuotes(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#11151E] px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-amber-400/45 hover:text-amber-300 disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-amber-400' : ''}`}
            aria-hidden="true"
          />
          <span>Actualiser</span>
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#11151E]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-[#0B0E15] text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                <th className="px-4 py-3">Actif</th>
                <th className="px-3 py-3 text-right">Prix</th>
                <th className="px-3 py-3 text-right">24h</th>
                <th className="hidden px-4 py-3 text-right sm:table-cell">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {loading && quotes.length === 0 ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3.5 text-slate-500">Chargement…</td>
                    <td className="font-data px-3 py-3.5 text-right text-slate-500">—</td>
                    <td className="font-data px-3 py-3.5 text-right text-slate-500">—</td>
                    <td className="hidden px-4 py-3.5 text-right text-slate-500 sm:table-cell">
                      —
                    </td>
                  </tr>
                ))
              ) : (
                quotes.map((q) => {
                  const isNegative = q.change24h?.startsWith('-');
                  const hasChange = Boolean(q.change24h && q.change24h.trim());
                  return (
                    <tr
                      key={q.symbol}
                      onClick={() => handleRowClick(q)}
                      className="group cursor-pointer transition hover:bg-white/[0.04]"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white group-hover:text-amber-300">
                            {q.symbol}
                          </span>
                          <ArrowUpRight
                            className="h-3.5 w-3.5 text-slate-600 transition group-hover:text-amber-400"
                            aria-hidden="true"
                          />
                        </div>
                        <span className="text-[11px] text-slate-500 uppercase">
                          {q.market}
                        </span>
                      </td>
                      <td className="font-data px-3 py-3 text-right text-sm font-semibold text-slate-100">
                        {q.price || '—'}
                      </td>
                      <td
                        className={`font-data px-3 py-3 text-right font-semibold ${
                          !hasChange
                            ? 'text-slate-500'
                            : isNegative
                              ? 'text-rose-400'
                              : 'text-emerald-400'
                        }`}
                      >
                        {q.change24h || '—'}
                      </td>
                      <td className="hidden px-4 py-3 text-right text-[11px] text-slate-400 sm:table-cell">
                        {q.source}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0B0E15] px-4 py-2.5 text-[11px] text-slate-400">
          <span>
            Cliquez sur une paire pour la charger dans l&apos;analyse IA
          </span>
          {formattedTime && (
            <span className="font-data text-slate-500">
              Màj {formattedTime}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
