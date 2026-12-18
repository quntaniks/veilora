import { releases, type Release } from './Downloads';
import { downloads } from '../config';
import { useState } from 'react';
import { ChevronRight, Globe2, ListFilter, ShieldCheck } from 'lucide-react';
import { AppCapture } from './AppCapture';
const modes = [
  {
    title: 'VPN tunnel',
    screen: 'tunnel',
    icon: Globe2,
    copy: 'Pick a relay or let Veilora choose one. Check your connection time and transfer speeds in the same view.',
  },
  {
    title: 'Ad Shield',
    screen: 'blocker',
    icon: ShieldCheck,
    copy: 'Block requests to unwanted domains with filter lists. On Android, switch to the standalone DNS blocker when you’re off the VPN.',
  },
  {
    title: 'Your servers',
    screen: 'servers',
    icon: ListFilter,
    copy: 'Save favorite locations or import a compatible OpenVPN profile on Android to connect to your own server.',
  },
];

function Handset({ mode }: { mode: number | null }) {
  const active = mode ?? 0;
  return (
    <div className="vl-art">
      <svg
        className="signal-wave"
        aria-hidden="true"
        viewBox="0 0 1200 540"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
      >
        {Array.from({ length: 68 }, (_, i) => (
          <path
            key={i}
            d={`M-20 ${390 + i * 1.5} C280 ${-40 + i * 8} 410 ${410 + i * 2} 660 ${330 - i} S980 ${10 + i * 6} 1240 ${135 + i * 2}`}
            strokeDasharray={`0.2 ${4 + ((i * 7) % 9)}`}
            strokeDashoffset={i * 3.6}
            strokeWidth={i % 5 === 0 ? 1.9 : 1.2}
            opacity={0.18 + 0.55 * Math.sin((i * Math.PI) / 68)}
          />
        ))}
      </svg>
      <div className="vl-phone" data-mode={active}>
        <AppCapture phone screen={modes[active].screen} label={'Veilora mobile · ' + modes[active].title} />
      </div>
    </div>
  );
}
export function AboutSection({ release }: { release?: Release }) {
  const apk = downloads.find((d) => d.os === 'Android')!;
  const missing = release && !release.assets.some((a) => a.name === apk.file);
  const [mode, setMode] = useState<number | null>(0);
  return (
    <section className="vl-showcase vl-wrap" aria-labelledby="vl-about-heading">
      <div>
        <p className="vl-kicker">Android app preview</p>
        <h2 id="vl-about-heading">
          Privacy in <br />
          <em>your pocket.</em>
        </h2>
        <div className="vl-modes">
          {modes.map(({ icon: Icon, title, copy }, i) => (
            <div key={title}>
              <button
                aria-expanded={i === mode}
                aria-controls={`vl-mode-${i}`}
                onClick={() => setMode((prev) => (prev === i ? null : i))}
              >
                <Icon size={21} />
                {title}
                <ChevronRight size={18} />
              </button>
              <p id={`vl-mode-${i}`} hidden={mode !== i}>
                {copy}
              </p>
            </div>
          ))}
        </div>
        <a className="solid apk" href={missing ? releases : apk.url}>
          <img alt="" src="./logos/android-button.png" />
          {missing ? 'Check Android releases ↗' : 'Download Android APK'}
        </a>
      </div>
      <Handset mode={mode} />
    </section>
  );
}
