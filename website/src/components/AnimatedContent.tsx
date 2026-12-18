import { Children, useRef, type ReactNode } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';

export interface AnimatedContentProps {
  children: ReactNode;
  distance?: number;
  direction?: 'vertical' | 'horizontal';
  reverse?: boolean;
  duration?: number;
  ease?: string;
  blur?: number;
  stagger?: number;
  threshold?: number;
  delay?: number;
  tilt?: boolean;
  className?: string;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

function TiltReveal({ children, distance = 48 }: { children: ReactNode; distance?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start 96%', 'end 4%'],
  });
  const rotateX = useTransform(scrollYProgress, [0, 0.35, 0.65, 1], [28, 0, 0, -28]);
  const scale = useTransform(scrollYProgress, [0, 0.35, 0.65, 1], [0.84, 1, 1, 0.84]);
  const y = useTransform(scrollYProgress, [0, 0.35, 0.65, 1], [distance, 0, 0, -distance]);
  const opacity = useTransform(scrollYProgress, [0, 0.22, 0.78, 1], [0.2, 1, 1, 0.2]);

  if (reducedMotion) return <div>{children}</div>;

  return (
    <div ref={ref} style={{ perspective: 1100 }}>
      <motion.div
        style={{
          rotateX,
          scale,
          y,
          opacity,
          transformOrigin: 'center center',
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}

export default function AnimatedContent({
  children,
  distance = 26,
  direction = 'vertical',
  reverse = false,
  duration = 0.45,
  blur = 0,
  stagger = 0.06,
  threshold = 0.1,
  delay = 0,
  tilt = false,
  className,
}: AnimatedContentProps) {
  const reducedMotion = useReducedMotion();
  if (tilt) {
    return (
      <TiltReveal distance={distance}>
        <div className={className}>{children}</div>
      </TiltReveal>
    );
  }

  const offset = reverse ? -distance : distance;
  const axis = direction === 'horizontal' ? { x: offset, y: 0 } : { x: 0, y: offset };

  const items = Children.toArray(children);

  const nodes = items.map((child, i) => (
    <motion.div
      key={i}
      initial={
        reducedMotion
          ? { opacity: 0 }
          : {
              opacity: 0,
              ...axis,
              ...(blur > 0 ? { filter: `blur(${blur}px)` } : {}),
            }
      }
      whileInView={
        reducedMotion
          ? { opacity: 1 }
          : {
              opacity: 1,
              x: 0,
              y: 0,
              ...(blur > 0 ? { filter: 'blur(0px)' } : {}),
            }
      }
      viewport={{ once: true, amount: threshold }}
      transition={{
        duration: reducedMotion ? 0.18 : duration,
        delay: delay + i * stagger,
        ease: EASE_OUT,
      }}
    >
      {child}
    </motion.div>
  ));

  return className ? <div className={className}>{nodes}</div> : <>{nodes}</>;
}
