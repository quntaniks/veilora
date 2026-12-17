import { useLayoutEffect, useRef } from 'react';

// Only share positions between controls changing in the same React commit.
const positions = new WeakMap<Element, DOMRect>();

export function Selection() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const marker = ref.current!;
    const track = marker.closest('nav, [role="group"]');
    if (!track || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let slide: Animation | undefined;
    const from = positions.get(track);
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
          { duration: 220, easing: 'cubic-bezier(.2,.85,.25,1.04)' },
        );
      }
    }
    return () => {
      // Sample the in-flight position so a second click can reverse immediately.
      positions.set(track, marker.getBoundingClientRect());
      slide?.cancel();
      queueMicrotask(() => positions.delete(track));
    };
  }, []);
  return <span ref={ref} className="selection" aria-hidden="true" />;
}
