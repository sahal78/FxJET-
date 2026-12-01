import { useEffect, useMemo, useRef } from 'react';
import type { ReviewItem } from '../data/defaultProfile';

export function ReviewsCarousel({ list }: { list: ReviewItem[] }) {
  const trackRef = useRef<HTMLDivElement>(null);

  const orderedReviews = useMemo(() => [...list], [list]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    let userInteracted = false;
    const stopAutoScroll = () => {
      userInteracted = true;
    };

    el.addEventListener('pointerdown', stopAutoScroll);
    el.addEventListener('wheel', stopAutoScroll, { passive: true });

    const interval = window.setInterval(() => {
      if (userInteracted || el.scrollLeft >= el.scrollWidth - el.clientWidth - 1) {
        window.clearInterval(interval);
        return;
      }
      el.scrollLeft += 1;
    }, 30);

    return () => {
      window.clearInterval(interval);
      el.removeEventListener('pointerdown', stopAutoScroll);
      el.removeEventListener('wheel', stopAutoScroll);
    };
  }, [orderedReviews.length]);

  if (!orderedReviews.length) return null;

  return (
    <section aria-label="Avis clients">
      <div className="mb-4">
        <p className="text-xs font-semibold tracking-wide text-amber-400">
          Communauté
        </p>
        <h2 className="font-display-serif mt-0.5 text-2xl font-bold text-white">
          Ils en parlent
        </h2>
      </div>
      <div
        ref={trackRef}
        className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-3 md:gap-5 md:overflow-visible md:px-0 md:pb-0"
      >
        {orderedReviews.map((review, index) => (
          <figure
            key={`${review.author}-${index}`}
            className="flex w-72 shrink-0 flex-col justify-between rounded-2xl border border-white/10 bg-[#11151E] p-5 md:w-auto"
          >
            <div>
              <p className="text-xs tracking-widest text-amber-400" aria-label="4 étoiles sur 5">
                ★★★★
              </p>
              <blockquote className="mt-2.5 text-sm leading-relaxed text-slate-200">
                « {review.text} »
              </blockquote>
            </div>
            <figcaption className="mt-4 border-t border-white/10 pt-3 text-xs font-bold text-slate-300">
              — {review.author}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
