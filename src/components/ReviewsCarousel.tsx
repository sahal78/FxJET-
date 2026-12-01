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
      <h2 className="pt-3 pb-3 text-xs font-black tracking-[0.18em] text-amber-300 uppercase">
        Ils en parlent
      </h2>
      <div
        ref={trackRef}
        className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1"
      >
        {orderedReviews.map((review, index) => (
          <figure
            key={`${review.author}-${index}`}
            className="w-64 shrink-0 rounded-2xl border border-white/10 bg-white/[0.06] p-4"
          >
            <p className="text-amber-300" aria-label="4 étoiles sur 5">
              ★★★★
            </p>
            <blockquote className="mt-1 text-sm leading-relaxed text-slate-200">
              « {review.text} »
            </blockquote>
            <figcaption className="mt-2 text-xs font-bold text-amber-300">
              — {review.author}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
