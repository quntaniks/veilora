import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

const slideVariants = {
  enter: (dir: number) => ({
    x: dir > 0 ? '8%' : '-8%',
    opacity: 0,
  }),
  center: {
    x: '0%',
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir > 0 ? '-8%' : '8%',
    opacity: 0,
  }),
};

export function AppCapture({
  screen,
  label,
  phone = false,
  direction = 0,
}: {
  screen: string;
  label: string;
  phone?: boolean;
  direction?: number;
}) {
  const reducedMotion = useReducedMotion();
  const src = './screens/' + screen + '.png';
  const width = phone ? 800 : 1823;
  const height = phone ? 1720 : 1107;

  return (
    <div className={'capture ' + (phone ? 'mobile-capture' : 'desktop')}>
      {phone ? (
        <img src={src} alt={label} width={width} height={height} />
      ) : (
        <AnimatePresence initial={false} mode="popLayout" custom={direction}>
          <motion.img
            key={screen}
            src={src}
            alt={label}
            width={width}
            height={height}
            custom={direction}
            variants={reducedMotion ? undefined : slideVariants}
            initial={reducedMotion ? { opacity: 0 } : 'enter'}
            animate={reducedMotion ? { opacity: 1 } : 'center'}
            exit={reducedMotion ? { opacity: 0 } : 'exit'}
            transition={{ duration: reducedMotion ? 0.15 : 0.24, ease: [0.23, 1, 0.32, 1] }}
          />
        </AnimatePresence>
      )}
    </div>
  );
}
