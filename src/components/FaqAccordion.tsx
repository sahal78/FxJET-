import type { FaqItem } from '../data/defaultProfile';

export function FaqAccordion({ list }: { list: FaqItem[] }) {
  if (!list.length) return null;

  return (
    <section className="mt-8" aria-label="Questions fréquentes">
      <h2 className="pb-3 text-xs font-black tracking-[0.18em] text-amber-300 uppercase">
        Questions fréquentes
      </h2>
      <div className="space-y-2">
        {list.map((item, idx) => (
          <details
            key={`${item.q}-${idx}`}
            className="group rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 transition hover:border-amber-400/40"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-bold text-white focus:outline-none">
              <span>{item.q}</span>
              <span
                aria-hidden="true"
                className="shrink-0 text-amber-300 transition-transform duration-200 group-open:rotate-45"
              >
                ＋
              </span>
            </summary>
            <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-slate-300">
              {item.a}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
