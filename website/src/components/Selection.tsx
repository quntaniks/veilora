import { useLayoutEffect, useRef } from 'react';

// Keep the last rect briefly so a 1-frame gap between links still glides smoothly.
const positions = new WeakMap<Element, { rect: DOMRect; ts: number }>();

export function Selection() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const marker = ref.current!;
    const track = marker.closest('nav, [role="group"]');
    if (!track || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let slide: Animation | undefined;
    const saved = positions.get(track);
    positions.delete(track);
    const from = saved && performance.now() - saved.ts < 120 ? saved.rect : undefined;
    if (from) {
      const to = marker.getBoundingClientRect();
      if (to.width && from.width) {
        const x = from.left - to.left;
        const y = from.top - to.top;
        slide = marker.animate(
          [
            { transform: `translate(${x}px, ${y}px) scaleX(${from.width / to.width})` },
            { transform: 'none' },
          ],
          { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
        );
      }
    } else {
      slide = marker.animate(
        [
          { opacity: 0, transform: 'scale(0.95)', transformOrigin: 'center' },
          { opacity: 1, transform: 'none', transformOrigin: 'center' },
        ],
        { duration: 160, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      );
    }
    return () => {
      // Sample the in-flight position so a second click or hover can reverse immediately.
      positions.set(track, { rect: marker.getBoundingClientRect(), ts: performance.now() });
      slide?.cancel();
    };
  }, []);
  return <span ref={ref} className="selection" aria-hidden="true" />;
}
