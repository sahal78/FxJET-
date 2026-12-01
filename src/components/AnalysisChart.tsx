import { Eye, EyeOff } from 'lucide-react';
import { useMemo, useState } from 'react';

export interface CandleBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface NumericLevels {
  entryLow: number;
  entryHigh: number;
  tp1: number;
  tp2?: number;
  stopLoss: number;
  support?: number;
  resistance?: number;
}

export interface ChartOverlay {
  entryTopPct: number;
  entryBottomPct: number;
  tpPct: number;
  slPct: number;
  trendStartXPct?: number;
  trendStartYPct?: number;
  trendEndXPct?: number;
  trendEndYPct?: number;
}

interface AnalysisChartProps {
  symbol: string;
  interval: string | null;
  candles: CandleBar[];
  levels?: NumericLevels;
  capturedImage?: string | null;
  overlay?: ChartOverlay;
}

function formatPriceAxis(val: number): string {
  if (!Number.isFinite(val)) return '';
  if (val >= 1000) return val.toLocaleString('fr-FR', { maximumFractionDigits: 0 });
  if (val >= 10) return val.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  return val.toLocaleString('fr-FR', { maximumFractionDigits: 4 });
}

function clampPct(v: number | undefined, fallback: number): number {
  if (typeof v !== 'number' || Number.isNaN(v)) return fallback;
  return Math.max(3, Math.min(97, v));
}

export function AnalysisChart({
  symbol,
  interval,
  candles,
  levels,
  capturedImage,
  overlay,
}: AnalysisChartProps) {
  const [showZones, setShowZones] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chartMetrics = useMemo(() => {
    if (!candles.length) return null;

    const prices: number[] = [];
    for (const c of candles) {
      prices.push(c.high, c.low);
    }
    if (showZones && levels) {
      for (const candidate of [
        levels.entryLow,
        levels.entryHigh,
        levels.tp1,
        levels.tp2,
        levels.stopLoss,
      ]) {
        if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0) {
          prices.push(candidate);
        }
      }
    }

    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    const span = Math.max(rawMax - rawMin, rawMax * 0.01 || 1);
    const pad = span * 0.1;

    return {
      minPrice: rawMin - pad,
      maxPrice: rawMax + pad,
    };
  }, [candles, levels, showZones]);

  const activeCandle =
    hoverIdx !== null && candles[hoverIdx]
      ? candles[hoverIdx]
      : candles[candles.length - 1];

  const renderCandlestickChart = () => {
    if (!candles.length || !chartMetrics) return null;

    const width = 640;
    const height = 290;
    const padLeft = 10;
    const padRight = 78;
    const padTop = 16;
    const padBottom = 22;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const { minPrice, maxPrice } = chartMetrics;
    const priceToY = (p: number) =>
      padTop + ((maxPrice - p) / Math.max(1e-9, maxPrice - minPrice)) * plotH;

    const stepX = plotW / candles.length;
    const bodyW = Math.max(3, Math.min(9, stepX * 0.62));

    const entryMin = levels
      ? Math.min(levels.entryLow, levels.entryHigh)
      : undefined;
    const entryMax = levels
      ? Math.max(levels.entryLow, levels.entryHigh)
      : undefined;

    const gridTicks = [0.2, 0.4, 0.6, 0.8].map(
      (ratio) => maxPrice - ratio * (maxPrice - minPrice)
    );

    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-2">
            <span className="font-bold text-white">
              {symbol || 'Graphique'} {interval ? `(${interval})` : ''}
            </span>
            {activeCandle && (
              <span className="tabular-nums text-slate-300">
                O {formatPriceAxis(activeCandle.open)} · H{' '}
                {formatPriceAxis(activeCandle.high)} · B{' '}
                {formatPriceAxis(activeCandle.low)} · C{' '}
                {formatPriceAxis(activeCandle.close)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowZones((prev) => !prev)}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-white/[0.05] px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-white/10"
          >
            {showZones ? (
              <>
                <EyeOff className="h-3 w-3" aria-hidden="true" />
                <span>Masquer zones</span>
              </>
            ) : (
              <>
                <Eye className="h-3 w-3" aria-hidden="true" />
                <span>Tracer zones</span>
              </>
            )}
          </button>
        </div>

        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0c0c10]">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="block h-auto w-full select-none"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {/* Grille horizontale */}
            {gridTicks.map((tick, idx) => {
              const y = priceToY(tick);
              return (
                <g key={idx}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="1"
                  />
                  <text
                    x={width - padRight + 6}
                    y={y + 3}
                    fill="#64748b"
                    fontSize="10"
                    fontFamily="IBM Plex Sans, sans-serif"
                  >
                    {formatPriceAxis(tick)}
                  </text>
                </g>
              );
            })}

            {/* Zones tracées par l'IA */}
            {showZones && levels && (
              <g>
                {/* Bande Zone d'entrée */}
                {typeof entryMin === 'number' &&
                  typeof entryMax === 'number' &&
                  Number.isFinite(entryMin) &&
                  Number.isFinite(entryMax) && (() => {
                    const yTop = priceToY(entryMax);
                    const yBot = priceToY(entryMin);
                    const boxH = Math.max(6, yBot - yTop);
                    const midY = yTop + boxH / 2;
                    return (
                      <g>
                        <rect
                          x={padLeft}
                          y={yTop}
                          width={plotW}
                          height={boxH}
                          fill="rgba(16, 185, 129, 0.16)"
                        />
                        <line
                          x1={padLeft}
                          y1={yTop}
                          x2={width - padRight}
                          y2={yTop}
                          stroke="#10b981"
                          strokeWidth="1"
                          strokeDasharray="4 3"
                        />
                        <line
                          x1={padLeft}
                          y1={yBot}
                          x2={width - padRight}
                          y2={yBot}
                          stroke="#10b981"
                          strokeWidth="1"
                          strokeDasharray="4 3"
                        />
                        <rect
                          x={width - padRight + 4}
                          y={midY - 9}
                          width={70}
                          height={18}
                          rx="4"
                          fill="#059669"
                        />
                        <text
                          x={width - padRight + 8}
                          y={midY + 3.5}
                          fill="#ffffff"
                          fontSize="9.5"
                          fontWeight="700"
                        >
                          Entrée
                        </text>
                      </g>
                    );
                  })()}

                {/* TP1 */}
                {typeof levels.tp1 === 'number' &&
                  Number.isFinite(levels.tp1) && (() => {
                    const y = priceToY(levels.tp1);
                    return (
                      <g>
                        <line
                          x1={padLeft}
                          y1={y}
                          x2={width - padRight}
                          y2={y}
                          stroke="#fbbf24"
                          strokeWidth="1.4"
                          strokeDasharray="5 3"
                        />
                        <rect
                          x={width - padRight + 4}
                          y={y - 9}
                          width={70}
                          height={18}
                          rx="4"
                          fill="#d97706"
                        />
                        <text
                          x={width - padRight + 8}
                          y={y + 3.5}
                          fill="#ffffff"
                          fontSize="9.5"
                          fontWeight="700"
                        >
                          TP1 {formatPriceAxis(levels.tp1)}
                        </text>
                      </g>
                    );
                  })()}

                {/* TP2 */}
                {typeof levels.tp2 === 'number' &&
                  Number.isFinite(levels.tp2) &&
                  levels.tp2 !== levels.tp1 && (() => {
                    const y = priceToY(levels.tp2);
                    return (
                      <g>
                        <line
                          x1={padLeft}
                          y1={y}
                          x2={width - padRight}
                          y2={y}
                          stroke="#f59e0b"
                          strokeWidth="1.2"
                          strokeDasharray="3 3"
                        />
                        <rect
                          x={width - padRight + 4}
                          y={y - 9}
                          width={70}
                          height={18}
                          rx="4"
                          fill="#b45309"
                        />
                        <text
                          x={width - padRight + 8}
                          y={y + 3.5}
                          fill="#ffffff"
                          fontSize="9.5"
                          fontWeight="700"
                        >
                          TP2 {formatPriceAxis(levels.tp2)}
                        </text>
                      </g>
                    );
                  })()}

                {/* Stop-Loss */}
                {typeof levels.stopLoss === 'number' &&
                  Number.isFinite(levels.stopLoss) && (() => {
                    const y = priceToY(levels.stopLoss);
                    return (
                      <g>
                        <line
                          x1={padLeft}
                          y1={y}
                          x2={width - padRight}
                          y2={y}
                          stroke="#fb7185"
                          strokeWidth="1.4"
                          strokeDasharray="5 3"
                        />
                        <rect
                          x={width - padRight + 4}
                          y={y - 9}
                          width={70}
                          height={18}
                          rx="4"
                          fill="#e11d48"
                        />
                        <text
                          x={width - padRight + 8}
                          y={y + 3.5}
                          fill="#ffffff"
                          fontSize="9.5"
                          fontWeight="700"
                        >
                          SL {formatPriceAxis(levels.stopLoss)}
                        </text>
                      </g>
                    );
                  })()}
              </g>
            )}

            {/* Bougies OHLC */}
            {candles.map((c, idx) => {
              const cx = padLeft + idx * stepX + stepX / 2;
              const isBull = c.close >= c.open;
              const color = isBull ? '#22c55e' : '#f43f5e';
              const yHigh = priceToY(c.high);
              const yLow = priceToY(c.low);
              const yOpen = priceToY(c.open);
              const yClose = priceToY(c.close);
              const topBody = Math.min(yOpen, yClose);
              const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));

              return (
                <g
                  key={c.time}
                  onMouseEnter={() => setHoverIdx(idx)}
                  className="cursor-crosshair"
                >
                  <rect
                    x={cx - stepX / 2}
                    y={padTop}
                    width={stepX}
                    height={plotH}
                    fill="transparent"
                  />
                  {hoverIdx === idx && (
                    <line
                      x1={cx}
                      y1={padTop}
                      x2={cx}
                      y2={padTop + plotH}
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                  )}
                  <line
                    x1={cx}
                    y1={yHigh}
                    x2={cx}
                    y2={yLow}
                    stroke={color}
                    strokeWidth="1.2"
                  />
                  <rect
                    x={cx - bodyW / 2}
                    y={topBody}
                    width={bodyW}
                    height={bodyH}
                    fill={color}
                    rx="0.8"
                  />
                </g>
              );
            })}
          </svg>
        </div>

        {showZones && levels && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-3 rounded-xs bg-emerald-500/70" />
              <span>Zone d&apos;entrée</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 bg-amber-400" />
              <span>Objectifs TP</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 bg-rose-400" />
              <span>Stop-Loss</span>
            </span>
          </div>
        )}
      </div>
    );
  };

  const renderAnnotatedCapture = () => {
    if (!capturedImage) return null;

    const entryTop = overlay
      ? clampPct(Math.min(overlay.entryTopPct, overlay.entryBottomPct), 52)
      : 52;
    const entryBot = overlay
      ? clampPct(Math.max(overlay.entryTopPct, overlay.entryBottomPct), 64)
      : 64;
    const entryHeight = Math.max(4, entryBot - entryTop);
    const tpY = overlay ? clampPct(overlay.tpPct, 24) : 24;
    const slY = overlay ? clampPct(overlay.slPct, 78) : 78;

    const hasTrendLine =
      overlay &&
      typeof overlay.trendStartXPct === 'number' &&
      typeof overlay.trendStartYPct === 'number' &&
      typeof overlay.trendEndXPct === 'number' &&
      typeof overlay.trendEndYPct === 'number';

    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="font-bold text-white">
            Capture analysée avec tracés IA
          </span>
          <button
            type="button"
            onClick={() => setShowZones((prev) => !prev)}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-white/[0.05] px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-white/10"
          >
            {showZones ? (
              <>
                <EyeOff className="h-3 w-3" aria-hidden="true" />
                <span>Masquer tracés</span>
              </>
            ) : (
              <>
                <Eye className="h-3 w-3" aria-hidden="true" />
                <span>Tracer zones</span>
              </>
            )}
          </button>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-white/15 bg-black">
          <img
            src={capturedImage}
            alt="Capture de graphique analysée"
            className="block h-auto max-h-80 w-full object-contain"
          />

          {showZones && overlay && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              {/* Zone d'entrée */}
              <rect
                x="0"
                y={entryTop}
                width="100"
                height={entryHeight}
                fill="rgba(16, 185, 129, 0.22)"
              />
              <line
                x1="0"
                y1={entryTop}
                x2="100"
                y2={entryTop}
                stroke="#10b981"
                strokeWidth="0.6"
                strokeDasharray="2 1.5"
              />
              <line
                x1="0"
                y1={entryTop + entryHeight}
                x2="100"
                y2={entryTop + entryHeight}
                stroke="#10b981"
                strokeWidth="0.6"
                strokeDasharray="2 1.5"
              />

              {/* Ligne TP */}
              <line
                x1="0"
                y1={tpY}
                x2="100"
                y2={tpY}
                stroke="#fbbf24"
                strokeWidth="0.7"
                strokeDasharray="2.5 1.5"
              />

              {/* Ligne SL */}
              <line
                x1="0"
                y1={slY}
                x2="100"
                y2={slY}
                stroke="#fb7185"
                strokeWidth="0.7"
                strokeDasharray="2.5 1.5"
              />

              {/* Ligne de tendance */}
              {hasTrendLine && (
                <line
                  x1={clampPct(overlay.trendStartXPct, 15)}
                  y1={clampPct(overlay.trendStartYPct, 70)}
                  x2={clampPct(overlay.trendEndXPct, 85)}
                  y2={clampPct(overlay.trendEndYPct, 30)}
                  stroke="#fbbf24"
                  strokeWidth="0.9"
                />
              )}
            </svg>
          )}

          {showZones && overlay && (
            <div className="pointer-events-none absolute inset-0">
              <span
                style={{ top: `${tpY}%` }}
                className="absolute right-2 -translate-y-1/2 rounded bg-amber-500/95 px-1.5 py-0.5 text-[10px] font-bold text-black shadow"
              >
                TP
              </span>
              <span
                style={{ top: `${entryTop + entryHeight / 2}%` }}
                className="absolute right-2 -translate-y-1/2 rounded bg-emerald-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow"
              >
                Zone d&apos;entrée
              </span>
              <span
                style={{ top: `${slY}%` }}
                className="absolute right-2 -translate-y-1/2 rounded bg-rose-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow"
              >
                SL
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  if (!candles.length && !capturedImage) return null;

  return (
    <div className="space-y-3">
      {capturedImage && renderAnnotatedCapture()}
      {candles.length > 0 && renderCandlestickChart()}
    </div>
  );
}
