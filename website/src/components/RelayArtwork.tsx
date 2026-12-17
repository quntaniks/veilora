import { memo } from 'react';

// Each side crops the existing atlas around a relay. The route and its
// travelling light share a path so they stay aligned as the artwork scales.
const relays = [
  {
    id: 'de',
    name: 'Germany',
    mapX: 524,
    mapY: 152,
    x: 202,
    y: 226,
    entry: 'M-32 102 Q80 92 202 226',
    exit: 'Q250 406 516 532',
  },
  {
    id: 'jp',
    name: 'Japan',
    mapX: 888,
    mapY: 187,
    x: 240,
    y: 288,
    entry: 'M492 80 Q302 75 240 288',
    exit: 'Q186 471 -56 530',
  },
];

export const RelayArtwork = memo(function RelayArtwork() {
  return (
    <div className="relay-art" aria-hidden="true">
      {relays.map(({ id, name, mapX, mapY, x, y, entry, exit }) => {
        const route = entry + ' ' + exit;
        return (
          <div className="relay-side" key={id}>
            <svg viewBox="0 0 440 600" focusable="false">
              <defs>
                <pattern id={id + '-dot'} width="7" height="7" patternUnits="userSpaceOnUse">
                  <circle cx="3.5" cy="3.5" r="1.65" fill="#365665" />
                </pattern>
                <mask id={id + '-land'} style={{ maskType: 'alpha' }}>
                  <image
                    href="./world-skeleton.svg"
                    width="2400"
                    height="1248"
                    x={x - mapX * 2.4}
                    y={y - mapY * 2.4}
                  />
                </mask>
              </defs>
              <rect width="440" height="600" mask={`url(#${id}-land)`} fill={`url(#${id}-dot)`} />
              <g fill="none" stroke="#58c5bc">
                <path d={route} strokeDasharray="3 6" strokeWidth="1.6" strokeLinecap="round" />
                <path
                  d={id === 'de' ? 'M-10 370 Q116 225 202 226' : 'M240 288 Q310 320 460 476'}
                  opacity=".45"
                />
              </g>
              <g className="route-light">
                <circle r="11" fill="var(--mint)" opacity=".18" />
                <circle r="4" fill="var(--mint)" stroke="white" strokeWidth="2" />
                <animateMotion dur={id === 'de' ? '4.8s' : '6s'} path={route} repeatCount="indefinite" />
              </g>
              <g transform={`translate(${x} ${y})`}>
                <circle className="beacon" r="19" fill="var(--mint)" opacity=".16" />
                <circle r="11" fill="#102c36" stroke="#48b7aa" />
                <circle r="6" fill="var(--mint)" />
              </g>
            </svg>
            <span style={{ left: (x / 440) * 100 + '%', top: (y / 600) * 100 + '%' }}>
              <img src={'./flags/' + id + '.svg'} alt="" />
              {name}
            </span>
          </div>
        );
      })}
      <svg
        className="relay-waves"
        viewBox="0 0 1440 420"
        preserveAspectRatio="none"
        fill="none"
        focusable="false"
      >
        {Array.from({ length: 34 }, (_, i) => (
          <path
            key={i}
            d={`M-30 ${40 + i * 7} C180 ${10 + i * 11} 300 ${444 - i * 7} 715 300 S1180 ${i * 10} 1470 ${140 + i * 6}`}
            stroke="#46869a"
            strokeWidth=".9"
            opacity=".42"
          />
        ))}
      </svg>
    </div>
  );
});
