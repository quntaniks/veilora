import beforeForbes from '../assets/comparison/before-forbes.png';
import afterForbes from '../assets/comparison/after-forbes.png';
import { useState } from 'react';
import {
  Star,
  ChevronLeft,
  ChevronRight,
  Globe2,
  ArrowUpRight,
  Image as ImageIcon,
  Megaphone,
  ScanEye,
  ArrowRight,
  ChevronsLeftRight,
  ShieldCheck,
  Columns2,
  ShieldOff,
  Laptop,
  LockKeyhole,
  GitBranch,
  Check,
  Ban,
  Radio,
} from 'lucide-react';
import { WindowsLogo, AndroidLogo, LinuxLogo } from '../BrandLogos';
import { destinations } from './VpnMapSection';
import { Selection } from './Selection';
import { AppCapture } from './AppCapture';
import { Safari } from './Safari';
import AnimatedContent from './AnimatedContent';
import { SITE_CONFIG } from '../config';

export function Product() {
  const [[index, direction], setPage] = useState([0, 0]);
  const screens = [
    ['overview', 'Overview'],
    ['network', 'VPN servers'],
    ['filters', 'Filter lists'],
  ];
  const [screen, label] = screens[index];
  return (
    <section className="stage vl-story" aria-label="Interactive desktop and Android preview">
      <div className="devices">
        <AppCapture screen={screen} label={'Veilora desktop · ' + label} direction={direction} />
        <div className="companion">
          <AppCapture phone screen="servers" label="Veilora mobile · Locations" />
        </div>
        <div className="switches gallery" role="group" aria-label="Desktop screens">
          {screens.map(([key, title], i) => (
            <button
              key={key}
              aria-pressed={i === index}
              onClick={() => {
                if (i !== index) setPage([i, i > index ? 1 : -1]);
              }}
            >
              {index === i && <Selection />}
              {title}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

// Keep the original photography and ad colors while applying the dark theme
// to the editorial text. Clip coordinates use the two 1024 x 496 captures.
function ForbesPreview({ before = false, offset = 0 }: { before?: boolean; offset?: number }) {
  const src = before ? beforeForbes : afterForbes;
  const clip = before ? 'forbes-before-media' : 'forbes-after-media';
  return (
    <svg
      className="news-preview"
      viewBox="0 0 1024 496"
      preserveAspectRatio="xMidYMin meet"
      role="img"
      aria-label={
        before ? 'Forbes with a banner above the headlines' : 'Forbes with headlines below the masthead'
      }
      style={{ transform: `translateX(${offset}%)` }}
    >
      <defs>
        <clipPath id={clip}>
          <rect width="1024" height={before ? 37 : 38} />
          {before && <rect y="57" width="1024" height="225" />}
          <rect x="61" y={before ? 445 : 194} width="603" height="302" />
          <rect x="55" y={before ? 300 : 49} width="50" height="16" />
          {!before && (
            <>
              <rect x="691" y="255" width="108" height="27" rx="5" />
              <rect x="904" y="313" width="62" height="62" />
              <rect x="904" y="417" width="62" height="62" />
            </>
          )}
        </clipPath>
      </defs>
      <image href={src} width="1024" height="496" className="news-copy" />
      <image href={src} width="1024" height="496" clipPath={`url(#${clip})`} className="news-media" />
      {before && (
        <rect
          aria-hidden="true"
          x="12"
          y="61"
          width="1000"
          height="217"
          rx="10"
          fill="rgba(239, 68, 68, 0.07)"
          stroke="#ef4444"
          strokeWidth="2"
          strokeDasharray="7 5"
        />
      )}
    </svg>
  );
}

export function Comparison() {
  const [split, setSplit] = useState(50);
  const [dragging, setDragging] = useState(false);
  const comparing = split > 0 && split < 100;
  const views = [
    { name: 'Before', icon: ShieldOff, value: 100 },
    { name: 'Compare', icon: Columns2, value: 50 },
    { name: 'After', icon: ShieldCheck, value: 0 },
  ];
  return (
    <section className="compare" aria-labelledby="comparison-title">
      <div className="vl-wrap comparison-header">
        <div>
          <h2 id="comparison-title">
            Explore the web, <em>without the clutter.</em>
          </h2>
        </div>
      </div>
      <div className="backdrop vl-wrap">
        <div className="browser">
          <Safari url="forbes.com">
            <div className={'split' + (dragging ? ' dragging' : '')}>
              <ForbesPreview />
              <div className="original" style={{ transform: `translateX(${split - 100}%)` }}>
                <div className="original-inner" style={{ transform: `translateX(${100 - split}%)` }}>
                  <ForbesPreview before />
                  <span className="ad-badge" aria-hidden="true">
                    AD
                  </span>
                </div>
              </div>
              <span
                aria-hidden="true"
                style={{ transform: `translateX(${split}%)`, opacity: comparing ? 1 : 0 }}
              >
                <ChevronsLeftRight />
              </span>
              <input
                type="range"
                min="0"
                max="100"
                value={split}
                aria-label="Compare Forbes screenshots with and without the banner ad"
                aria-valuetext={split + '% before filtering'}
                onChange={(e) => {
                  setDragging(true);
                  setSplit(+e.target.value);
                }}
              />
            </div>
          </Safari>
          <div className="view-picker" role="group" aria-label="Screenshot view">
            {views.map(({ name, icon: Icon, value }) => (
              <button
                key={name}
                aria-pressed={value === 50 ? comparing : split === value}
                onClick={() => {
                  setDragging(false);
                  setSplit(value);
                }}
              >
                {(value === 50 ? comparing : split === value) && <Selection />}
                <Icon size={16} />
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

const requests = [
  { host: 'ads.example', icon: Megaphone, matches: true },
  { host: 'images.example', icon: ImageIcon, matches: false },
  { host: 'tracker.example', icon: ScanEye, matches: true },
];

function FilterDemo() {
  const [shield, setShield] = useState(true);
  const blockedCount = shield ? requests.filter((request) => request.matches).length : 0;
  return (
    <article className="filter-demo">
      <h3>See what gets through.</h3>
      <p>Try Ad Shield on three sample requests.</p>
      <div className="request-list">
        <div className="request-head">
          <span role="status">
            {blockedCount} of {requests.length} blocked
          </span>
          <button role="switch" aria-checked={shield} onClick={() => setShield(!shield)}>
            Demo filter <i />
          </button>
        </div>
        {requests.map(({ host, icon: Icon, matches }) => {
          const blocked = shield && matches;
          return (
            <div className="request" key={host}>
              <Icon size={16} />
              {host}
              <div className="request-path" aria-hidden="true" key={'path' + shield} data-stop={blocked}>
                <i />
              </div>
              <span key={String(blocked)} className={blocked ? 'blocked' : ''}>
                {blocked ? <Ban size={14} /> : <Check size={14} />}
                {blocked ? 'Blocked' : 'Allowed'}
              </span>
            </div>
          );
        })}
      </div>
    </article>
  );
}

function FavoriteDemo() {
  const [index, setIndex] = useState(0);
  const [saved, setSaved] = useState([destinations[0].code]);
  const { code, name, x, y } = destinations[index];
  const star = saved.includes(code);
  function move(delta: number) {
    setIndex((current) => (current + delta + destinations.length) % destinations.length);
  }
  return (
    <article className="relay-demo">
      <h3>Find your favorite.</h3>
      <p>Browse the map and star a relay. On Android, you can also import an OpenVPN profile.</p>
      <div className="favorite-map">
        <svg aria-hidden="true" viewBox="0 0 480 216" preserveAspectRatio="xMidYMid slice">
          <defs>
            <mask id="favorite-land" style={{ maskType: 'alpha' }}>
              <image
                href="./world-skeleton.svg"
                width="3400"
                height="1768"
                key={code}
                className="relay-land"
                x={240 - x * 3.4}
                y={92 - y * 3.4}
              />
            </mask>
            <pattern id="favorite-dots" width="6" height="6" patternUnits="userSpaceOnUse">
              <circle cx="3" cy="3" r="1.6" fill="#82afeb" />
            </pattern>
          </defs>
          <rect width="480" height="216" fill="url(#favorite-dots)" mask="url(#favorite-land)" />
          <path
            d="M-12 148 Q110 -6 240 92 T500 40"
            fill="none"
            stroke="#3979d7"
            strokeWidth="1.5"
            strokeDasharray="4 5"
          />
          <circle className="beacon" cx="240" cy="92" r="20" fill="#106af3" opacity=".15" />
          <circle cx="240" cy="92" r="8" fill="#106af3" stroke="white" strokeWidth="3" />
        </svg>
        <div className="relay-picker">
          <button aria-label="Previous relay" onClick={() => move(-1)}>
            <ChevronLeft size={19} />
          </button>
          <button
            className="favorite"
            aria-label={'Favorite ' + name + ' in the demo'}
            aria-pressed={star}
            onClick={() => setSaved(star ? saved.filter((id) => id !== code) : [...saved, code])}
          >
            <img src={'./flags/' + code + '.svg'} alt="" />
            <strong aria-live="polite">{name}</strong>
            <span>{star ? 'Saved' : 'Save'}</span>
            <Star size={20} fill={star ? '#ffbe41' : 'none'} />
          </button>
          <button aria-label="Next relay" onClick={() => move(1)}>
            <ChevronRight size={19} />
          </button>
        </div>
      </div>
    </article>
  );
}

function History() {
  return (
    <article className="history">
      <h3>Follow the code.</h3>
      <p>Explore the changes behind each release.</p>
      <a href={SITE_CONFIG.githubUrl + '/commits/main/'}>
        <GitBranch /> View commit history <ArrowUpRight />
      </a>
      <svg aria-hidden="true" className="commit-graph" viewBox="0 0 500 138" fill="none">
        <path d="M0 74H500" stroke="#7192be" strokeWidth="2" />
        <path
          d="M94 74 C144 74 138 24 192 24 H310 C360 24 350 74 408 74"
          stroke="#67dccc"
          strokeWidth="2"
        />
        <path d="M242 74 C292 74 291 110 340 110 H500" stroke="#558bff" strokeWidth="2" />
        {[32, 94, 188, 242, 408, 464].map((x) => (
          <circle key={x} cx={x} cy="74" r="6" fill="#132647" stroke="#abc8f4" strokeWidth="2" />
        ))}
        {[192, 250, 310].map((x) => (
          <circle key={x} cx={x} cy="24" r="6" fill="#122745" stroke="#67dccc" strokeWidth="2" />
        ))}
        <circle className="beacon" cx="408" cy="74" r="18" fill="#9bd1ff" opacity=".25" />
        <circle cx="408" cy="74" r="6" fill="#fff" />
      </svg>
    </article>
  );
}

function ProtocolDemo() {
  const [protocol, setProtocol] = useState('OpenVPN');
  return (
    <article className="protocol-demo">
      <h3>Choose your protocol.</h3>
      <p>Select a VPN protocol to see where it works.</p>
      <div className="switches" role="group" aria-label="VPN protocol">
        {['OpenVPN', 'SoftEther'].map((name) => (
          <button key={name} aria-pressed={protocol === name} onClick={() => setProtocol(name)}>
            {protocol === name && <Selection />}
            <img src={'./logos/' + name.toLowerCase() + '.png'} alt="" />
            {name}
          </button>
        ))}
      </div>
      <div className="tunnel" aria-hidden="true" key={protocol}>
        <Laptop size={20} />
        <div />
        <span>
          <LockKeyhole size={16} />
          {protocol}
        </span>
        <div />
        <Globe2 size={20} />
      </div>
      <div className="platform-list" aria-live="polite">
        <span>
          <WindowsLogo />
          Windows
        </span>
        {protocol === 'OpenVPN' ? (
          <>
            <span>
              <LinuxLogo />
              Linux
            </span>
            <span>
              <AndroidLogo />
              Android
            </span>
          </>
        ) : (
          <small>Requires the SoftEther runtime.</small>
        )}
      </div>
    </article>
  );
}

export function Features() {
  return (
    <section id="features" className="features vl-wrap" aria-label="Feature examples">
      <FilterDemo />
      <FavoriteDemo />
      <History />
      <ProtocolDemo />
    </section>
  );
}

export function Privacy() {
  return (
    <section className="privacy" id="privacy">
      <div className="vl-wrap">
        <p className="vl-kicker">Privacy</p>
        <h2>
          Where does your <em>traffic go?</em>
        </h2>
        <div className="flow">
          <AnimatedContent distance={24} duration={0.45} stagger={0.07} threshold={0.12}>
            {(
              [
                [
                  Laptop,
                  'Your device',
                  'Desktop filtering uses a local proxy. Android offers a separate DNS blocking mode. Request logs can include domains.',
                ],
                [
                  LockKeyhole,
                  'VPN tunnel',
                  'When connected, the tunnel encrypts traffic between your device and the VPN relay. Use HTTPS for the rest of the journey.',
                ],
                [
                  Radio,
                  'Public relay',
                  'VPN Gate relays are run by volunteers. Logging policies and performance vary. Check the operator before connecting.',
                ],
              ] as const
            ).map(([Icon, title, copy], i) => (
              <div key={i}>
                <span>
                  <Icon />
                </span>
                {i < 2 && <ArrowRight />}
                <h3>
                  {String(i + 1).padStart(2, '0')}　{title}
                </h3>
                <p>{copy}</p>
              </div>
            ))}
          </AnimatedContent>
        </div>
      </div>
    </section>
  );
}
