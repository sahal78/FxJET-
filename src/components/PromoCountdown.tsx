import { useEffect, useState } from 'react';
import { getPromoInfo, type PageItem } from '../data/defaultProfile';

export function PromoCountdown({ items }: { items: PageItem[] }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const endDates = items
    .map((item) => (item.kind === 'formation' ? getPromoInfo(item, now)?.end : null))
    .filter((end): end is number => typeof end === 'number');

  if (endDates.length === 0) return null;

  const soonestEnd = Math.min(...endDates);
  const remaining = Math.max(0, soonestEnd - now);
  if (!remaining) return null;

  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor(remaining / 3600000) % 24;
  const minutes = Math.floor(remaining / 60000) % 60;
  const seconds = Math.floor(remaining / 1000) % 60;

  const unitClass =
    'tabular-nums rounded-md bg-red-900/80 px-1.5 py-0.5 text-sm font-bold text-white';

  return (
    <div className="sticky top-2 z-10 mt-6 overflow-hidden rounded-2xl border border-red-500/40 shadow-lg">
      <p className="bg-red-600 px-3 py-1.5 text-center text-xs font-black tracking-wide text-white uppercase">
        Promo sur les formations
      </p>
      <p className="flex flex-wrap items-center justify-center gap-1.5 bg-red-950/90 px-3 py-2 text-xs font-bold text-red-200 backdrop-blur-sm">
        <span>Fin de la promo dans</span>
        {days > 0 && <span className={unitClass}>{days} j</span>}
        <span className={unitClass}>{hours} h</span>
        <span className={unitClass}>{minutes} min</span>
        <span className={unitClass}>{seconds} s</span>
      </p>
    </div>
  );
}
