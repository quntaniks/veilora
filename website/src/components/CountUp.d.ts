import type { CSSProperties } from 'react';

export interface CountUpProps {
  to: number;
  from?: number;
  direction?: 'up' | 'down';
  delay?: number;
  duration?: number;
  className?: string;
  style?: CSSProperties;
  startWhen?: boolean;
  separator?: string;
  mode?: 'count' | 'slot';
  easing?: 'linear' | 'easeOut' | 'expo' | 'spring';
  format?: 'standard' | 'compact';
  prefix?: string;
  suffix?: string;
  decimals?: number;
  trigger?: 'view' | 'mount';
  replayOnHover?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
}

export default function CountUp(props: CountUpProps): React.JSX.Element;
