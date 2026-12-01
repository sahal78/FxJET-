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
    'font-data rounded-md bg-[#0B0E15] px-2 py-0.5 text-xs font-bold text-amber-300 border border-amber-400/30';

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/30 bg-[#11151E] px-4 py-3">
      <p className="text-xs font-bold tracking-wider text-red-400 uppercase">
        Offre promotionnelle limitée sur les formations
      </p>
      <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-300">
        <span>Fin dans</span>
        {days > 0 && <span className={unitClass}>{days}j</span>}
        <span className={unitClass}>{hours}h</span>
        <span className={unitClass}>{minutes}m</span>
        <span className={unitClass}>{seconds}s</span>
      </p>
    </div>
  );
}
