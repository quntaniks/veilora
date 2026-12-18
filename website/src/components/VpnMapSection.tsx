import { useState } from 'react';
import { Plane, Power, Shuffle } from 'lucide-react';

export const destinations = [
  { name: 'Japan', code: 'jp', x: 888, y: 187 },
  { name: 'Iceland', code: 'is', x: 439, y: 112 },
  { name: 'Singapore', code: 'sg', x: 788, y: 257 },
  { name: 'Sweden', code: 'se', x: 550, y: 127 },
  { name: 'Germany', code: 'de', x: 524, y: 152 },
  { name: 'Switzerland', code: 'ch', x: 524, y: 159 },
  { name: 'Netherlands', code: 'nl', x: 514, y: 146 },
];
const origin = { x: 716, y: 214 };

export function Atlas({
  index,
  connected,
  prefix,
}: {
  index: number;
  connected: boolean;
  prefix: string;
}) {
  const relay = destinations[index];
  const route = `M${origin.x},${origin.y} Q${(origin.x + relay.x) / 2},${Math.min(origin.y, relay.y) - 125} ${relay.x},${relay.y}`;
  return (
    <div
      className="vl-canvas"
      style={{ transform: connected ? `scale(1.04) translateX(${(700 - relay.x) / 110}%)` : undefined }}
    >
      <svg viewBox="0 0 1000 520" aria-hidden="true">
        <defs>
          <mask id={prefix + 'land'} style={{ maskType: 'alpha' }}>
            <image href="./world-skeleton.svg" width="1000" height="520" />
          </mask>
          <pattern id={prefix + 'grid'} width="5" height="5" patternUnits="userSpaceOnUse">
            <circle cx="2.5" cy="2.5" r="1.55" fill="#57779c" />
          </pattern>
        </defs>
        <rect width="1000" height="520" fill={`url(#${prefix}grid)`} mask={`url(#${prefix}land)`} />
        {connected && (
          <g key={relay.code}>
            <path d={route} stroke="var(--sky)" strokeWidth="2" fill="none" />
            <circle className="vl-packet" r="3" fill="white">
              <animateMotion dur="3s" path={route} repeatCount="indefinite" />
            </circle>
            <circle
              className="beacon"
              cx={relay.x}
              cy={relay.y}
              r="23"
              fill="var(--sky)"
              opacity=".14"
            />
            <circle cx={relay.x} cy={relay.y} r="8" fill="var(--sky)" stroke="#0c2340" strokeWidth="3" />
          </g>
        )}
        <circle cx={origin.x} cy={origin.y} r="8" fill="#fff" stroke="#101928" strokeWidth="3" />
      </svg>
      {connected && (
        <span
          key={index}
          className="vl-pin"
          style={{
            left: 'clamp(60px, ' + relay.x / 10 + '%, 100% - 60px)',
            top: relay.y / 5.2 + '%',
          }}
        >
          <img src={`./flags/${relay.code}.svg`} alt="" />
          {relay.name}
        </span>
      )}
    </div>
  );
}
export function VpnMapSection() {
  const [index, setIndex] = useState(0);
  const [connected, setConnected] = useState(true);
  const relay = destinations[index];
  function choose(i: number) {
    setIndex(i);
    setConnected(true);
  }
  return (
    <section className="vl-map vl-wrap" aria-labelledby="vl-map-heading">
      <p className="vl-kicker">Interactive demo</p>
      <h2 id="vl-map-heading">
        Choose your <em>exit.</em>
      </h2>
      <p className="vl-copy">
        Try a route from India to a VPN relay. This preview leaves your connection unchanged.
      </p>
      <div className="vl-atlas">
        <Atlas index={index} connected={connected} prefix="demo" />
        <div className="vl-console">
          <div className="vl-route" data-connected={connected} aria-live="polite">
            <span>{connected ? 'Preview connected' : 'Preview disconnected'}</span>
            <b>
              India <Plane size={16} className="vl-plane" aria-hidden="true" />{' '}
              {connected ? relay.name : 'Direct'}
            </b>
          </div>
          <div className="vl-controls">
            <button
              onClick={() =>
                choose(
                  (index + 1 + Math.floor(Math.random() * (destinations.length - 1))) %
                    destinations.length,
                )
              }
            >
              <Shuffle size={16} />
              Quick connect
            </button>
            <button
              aria-label={connected ? 'Disconnect preview' : 'Connect preview'}
              aria-pressed={connected}
              onClick={() => setConnected(!connected)}
            >
              <Power size={20} />
            </button>
          </div>
        </div>
      </div>
      <div className="vl-countries" aria-label="Demo locations" role="group">
        {destinations.map((country, i) => (
          <button
            title={'Preview a route to ' + country.name}
            key={country.code}
            aria-pressed={connected && index === i}
            onClick={() => choose(i)}
          >
            <img src={`./flags/${country.code}.svg`} alt="" />
            {country.name}
          </button>
        ))}
      </div>
    </section>
  );
}
