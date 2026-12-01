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
      <h2 className="pt-2 text-xs font-semibold tracking-wide text-amber-400">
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
        className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#11151E] text-left transition duration-150 hover:border-amber-400/45 focus-visible:outline-2 focus-visible:outline-amber-400"
      >
        <div className="relative w-full overflow-hidden">
          {hasImage ? (
            <img
              src={item.image}
              alt={item.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="aspect-[16/10] w-full object-cover transition duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex aspect-[16/10] w-full items-center justify-center bg-gradient-to-br from-[#1b2232] via-[#11151E] to-[#090B10] px-4">
              <div className="flex items-center gap-2.5 text-amber-300/90">
                <GraduationCap className="h-6 w-6 shrink-0" aria-hidden="true" />
                <span className="text-sm font-semibold">{item.title}</span>
              </div>
            </div>
          )}

          {promo && (
            <span className="absolute top-3 right-3 rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-bold tracking-wide text-white shadow-md">
              PROMO{promo.pct ? ` −${promo.pct} %` : ''}
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-col justify-between p-5">
          <div>
            <p className="text-base font-bold leading-snug text-white group-hover:text-amber-200">
              {item.title}
            </p>
            {item.subtitle && (
              <p className="mt-1 text-xs font-medium text-slate-400">
                {item.subtitle}
              </p>
            )}
            {item.description && (
              <p className="mt-2.5 text-sm leading-relaxed whitespace-pre-line text-slate-300">
                {item.description}
              </p>
            )}
          </div>

          <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
            {item.price ? (
              <span className="font-data text-base font-extrabold text-amber-300">
                {formatPrice(item.price, item.currency)}
                {promo?.pct && item.oldPrice ? (
                  <s className="ml-2 text-xs font-semibold text-slate-500">
                    {formatPrice(item.oldPrice, item.currency)}
                  </s>
                ) : null}
              </span>
            ) : (
              <span />
            )}

            <span className="shrink-0 whitespace-nowrap rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white transition-colors group-hover:bg-red-500">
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
      className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#11151E] px-4 py-3.5 transition duration-150 hover:border-white/25 focus-visible:outline-2 focus-visible:outline-amber-400"
    >
      <PlatformIcon url={href} />
      <div className="min-w-0 flex-1">
        <p className="font-bold leading-snug text-white">{item.title}</p>
        {item.subtitle && (
          <p className="mt-0.5 truncate text-sm text-slate-400">{item.subtitle}</p>
        )}
      </div>
      <ArrowUpRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
    </a>
  );
}
