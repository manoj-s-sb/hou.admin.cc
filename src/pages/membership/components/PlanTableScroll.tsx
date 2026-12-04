import React, { useCallback, useEffect, useRef, useState } from 'react';

interface Props {
  children: React.ReactNode;
  style?: React.CSSProperties;
}

/**
 * The card around a plans comparison table (one column per plan). When there are more plans
 * than fit across, the table scrolls sideways INSIDE this card — and says so: a short hint line
 * appears above it and a soft shadow on the right edge shows that more plans are off-screen.
 * (The first "Feature" column stays in place via `sticky` on its own cells, see FeatureLabel /
 * PlanHead in ../index.tsx, so row names never scroll away.)
 */
const PlanTableScroll: React.FC<Props> = ({ children, style }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges(prev => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    measure();
    const el = scrollRef.current;
    if (!el) return undefined;
    // Re-measure when the card resizes (window changes) or the table grows (a plan is added).
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    if (el.firstElementChild) observer?.observe(el.firstElementChild);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const scrollable = edges.left || edges.right;

  return (
    // `group` + data-scrolled: the fixed Feature column draws its right-hand divider only while
    // the table is actually scrolled sideways (see STICKY_EDGE in ../index.tsx).
    <div
      className="group overflow-hidden rounded-[10px] border border-cmx-border bg-white"
      data-scrolled={edges.left ? 'true' : 'false'}
      style={style}
    >
      {scrollable && (
        <div className="border-b border-gray-100 bg-gray-50 px-3.5 py-1.5 text-[11px] text-sub">
          Scroll sideways to see all plans — the feature names stay in place.
        </div>
      )}
      <div className="relative">
        <div ref={scrollRef} className="overflow-x-auto" onScroll={measure}>
          {children}
        </div>
        {edges.right && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-black/10 to-transparent"
          />
        )}
      </div>
    </div>
  );
};

export default PlanTableScroll;
