import type { FaqItem } from '../data/defaultProfile';

export function FaqAccordion({ list }: { list: FaqItem[] }) {
  if (!list.length) return null;

  return (
    <section id="faq" aria-label="Questions fréquentes">
      <div className="mb-4">
        <p className="text-xs font-semibold tracking-wide text-amber-400">
          Support &amp; Réponses
        </p>
        <h2 className="font-display-serif mt-0.5 text-2xl font-bold text-white">
          Questions fréquentes
        </h2>
      </div>
      <div className="space-y-2.5">
        {list.map((item, idx) => (
          <details
            key={`${item.q}-${idx}`}
            className="group rounded-2xl border border-white/10 bg-[#11151E] px-5 py-4 transition hover:border-amber-400/40"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-white focus:outline-none">
              <span>{item.q}</span>
              <span
                aria-hidden="true"
                className="shrink-0 text-amber-400 transition-transform duration-200 group-open:rotate-45"
              >
                ＋
              </span>
            </summary>
            <p className="mt-2.5 text-sm leading-relaxed whitespace-pre-line text-slate-300">
              {item.a}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
