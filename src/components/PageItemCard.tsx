import { ArrowUpRight, GraduationCap } from 'lucide-react';
import { useState } from 'react';
import {
  getPromoInfo,
  normalizeUrl,
  type PageItem,
} from '../data/defaultProfile';
import { PlatformIcon } from './PlatformIcon';

function formatPrice(price: number, currency?: string): string {
  return `${price.toLocaleString('fr-FR')} ${currency?.trim() || '$'}`;
}

export function PageItemCard({
  item,
  onBuyFormation,
}: {
  item: PageItem;
  onBuyFormation?: (item: Extract<PageItem, { kind: 'formation' }>) => void;
}) {
  const [imgError, setImgError] = useState(false);

  if (item.kind === 'title') {
    return (
      <h2 className="pt-3 text-xs font-black tracking-[0.18em] text-amber-300 uppercase">
        {item.title}
      </h2>
    );
  }

  const href = normalizeUrl(item.url);

  if (item.kind === 'formation') {
    const promo = getPromoInfo(item);
    const hasImage = Boolean(item.image && !imgError);

    return (
      <button
        type="button"
        onClick={() => onBuyFormation?.(item)}
        className="block w-full overflow-hidden rounded-2xl border border-white/10 bg-[#17171c] text-left transition duration-150 hover:border-amber-400/60 focus-visible:outline-2 focus-visible:outline-amber-400"
      >
        <div className="relative">
          {hasImage ? (
            <img
              src={item.image}
              alt={item.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="aspect-[27/10] w-full object-cover"
            />
          ) : (
            <div className="flex aspect-[27/10] w-full items-center justify-center bg-gradient-to-br from-[#2a1f09] via-[#17171c] to-[#0f172a] px-4">
              <div className="flex items-center gap-2.5 text-amber-300/80">
                <GraduationCap className="h-6 w-6 shrink-0" aria-hidden="true" />
                <span className="text-sm font-semibold">{item.title}</span>
              </div>
            </div>
          )}

          {promo && (
            <span className="absolute top-2 right-2 rounded-full bg-red-600 px-3 py-1 text-xs font-black tracking-wide text-white shadow-lg ring-2 ring-white/80">
              PROMO{promo.pct ? ` −${promo.pct} %` : ''}
            </span>
          )}
        </div>

        <div className="p-4">
          <p className="font-bold leading-snug text-white">{item.title}</p>
          {item.subtitle && (
            <p className="mt-0.5 text-sm text-slate-400">{item.subtitle}</p>
          )}
          {item.description && (
            <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-slate-300">
              {item.description}
            </p>
          )}

          <div className="mt-3 flex items-center justify-between gap-3">
            {item.price ? (
              <span className="tabular-nums text-lg font-extrabold text-amber-300">
                {formatPrice(item.price, item.currency)}
                {promo?.pct && item.oldPrice ? (
                  <s className="ml-2 text-sm font-semibold text-slate-500">
                    {formatPrice(item.oldPrice, item.currency)}
                  </s>
                ) : null}
              </span>
            ) : (
              <span />
            )}

            <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-400 px-4 py-2 text-sm font-bold text-black transition-colors hover:bg-amber-300">
              {item.cta?.trim() || "Je m'inscris"} ›
            </span>
          </div>
        </div>
      </button>
    );
  }

  return (
    <a
      href={href ?? '#'}
      target={href ? '_blank' : undefined}
      rel={href ? 'noopener noreferrer' : undefined}
      className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3.5 transition duration-150 hover:border-amber-400/60 hover:bg-white/[0.09] focus-visible:outline-2 focus-visible:outline-amber-400"
    >
      <PlatformIcon url={href} />
      <div className="min-w-0 flex-1">
        <p className="font-bold leading-snug text-white">{item.title}</p>
        {item.subtitle && (
          <p className="mt-0.5 truncate text-sm text-slate-400">{item.subtitle}</p>
        )}
      </div>
      <ArrowUpRight className="h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
    </a>
  );
}
