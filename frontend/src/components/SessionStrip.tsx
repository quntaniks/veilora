import { type TrafficPoint, type VPNEngine, type VPNServer } from '@/context/VPNStateContext';

import { OfficialFlag } from './OfficialFlag';
import { SessionTimer } from './SessionTimer';

import './SessionStrip.css';

interface SessionStripProps {
  isConnected: boolean;
  connectedCountryCode: string;
  connectedCountryName: string;
  connectedHostName: string;
  connectedIP: string;
  connectedSeconds: number;
  engine: VPNEngine;
  selectedServer: VPNServer | null;
  matchedActiveServer: VPNServer | null;
  uploadBps: number;
  downloadBps: number;
  trafficHistory: TrafficPoint[];
  onChangeServer: () => void;
}

function formatRate(bps: number): { value: string; unit: string } {
  if (!bps || bps <= 0) return { value: '0.0', unit: 'Mbps' };
  if (bps < 100_000) {
    return { value: `${Math.round(bps / 1_000)}`, unit: 'Kbps' };
  }
  return { value: (bps / 1_000_000).toFixed(1), unit: 'Mbps' };
}

function buildPolyline(values: number[], maxMbps: number, width: number, height: number): string {
  const count = values.length;
  if (count === 0) return '';
  if (count === 1) {
    const y = height - Math.min(1, values[0] / maxMbps) * height;
    return `0,${y.toFixed(1)} ${width},${y.toFixed(1)}`;
  }
  return values
    .map((val, idx) => {
      const x = (idx / (count - 1)) * width;
      const y = height - Math.min(1, Math.max(0, val) / maxMbps) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function SessionStrip({
  isConnected,
  connectedCountryCode,
  connectedCountryName,
  connectedHostName,
  connectedIP,
  connectedSeconds,
  engine,
  selectedServer,
  matchedActiveServer,
  uploadBps,
  downloadBps,
  trafficHistory,
  onChangeServer,
}: SessionStripProps) {
  const displayServer = isConnected ? matchedActiveServer : selectedServer;
  const countryCode = isConnected ? connectedCountryCode : (selectedServer?.countryShort ?? '');
  const countryName = isConnected
    ? connectedCountryName || connectedHostName || 'Connected relay'
    : selectedServer?.countryLong || selectedServer?.countryShort || 'Automatic';
  const subLabel = isConnected
    ? connectedHostName || connectedIP || 'Active tunnel'
    : selectedServer
      ? `${selectedServer.hostName} · Selected target`
      : 'Chooses a relay when you connect.';

  const serverLabel =
    (isConnected ? connectedHostName : selectedServer?.hostName) || (engine === 'softether' ? 'SoftEther' : 'OpenVPN');
  const hasPing = Boolean(displayServer?.ping && displayServer.ping > 0);
  const up = formatRate(uploadBps);
  const down = formatRate(downloadBps);

  // Build 24-point series in Mbps for the speed chart.
  const paddedHistory: TrafficPoint[] =
    trafficHistory.length > 0
      ? [
          ...Array.from({ length: Math.max(0, 24 - trafficHistory.length) }, () => ({
            uploadBps: 0,
            downloadBps: 0,
          })),
          ...trafficHistory,
        ]
      : Array.from({ length: 24 }, () => ({ uploadBps: 0, downloadBps: 0 }));

  const downMbps = paddedHistory.map((p) => p.downloadBps / 1_000_000);
  const upMbps = paddedHistory.map((p) => p.uploadBps / 1_000_000);
  const peakMbps = Math.max(4, ...downMbps, ...upMbps);
  const maxAxis = Math.ceil(peakMbps / 4) * 4;
  const ticks = [maxAxis, (maxAxis * 3) / 4, maxAxis / 2, maxAxis / 4, 0];

  const chartW = 200;
  const chartH = 52;
  const downPoints = buildPolyline(downMbps, maxAxis, chartW, chartH);
  const upPoints = buildPolyline(upMbps, maxAxis, chartW, chartH);

  return (
    <section className="session-strip" aria-label="Session speed and details">
      <div className="session-strip__left">
        <div className="session-strip__endpoint">
          <div className="session-strip__identity">
            {countryCode ? (
              <OfficialFlag code={countryCode} title={countryName} />
            ) : (
              <span className="session-strip__globe" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13.5 13.5 0 0 0 0 18M12 3a13.5 13.5 0 0 1 0 18" />
                </svg>
              </span>
            )}
            <div className="session-strip__names">
              <span className="session-strip__country">{countryName}</span>
              <span className="session-strip__host">{subLabel}</span>
            </div>
          </div>
          <button type="button" className="session-strip__change-btn" onClick={onChangeServer}>
            {isConnected || selectedServer ? 'Change' : 'Choose'}
          </button>
        </div>

        {isConnected && (
          <div className="session-strip__connection">
            <span className="session-strip__conn-label">Live traffic</span>
            <div className="session-strip__speeds">
              <span className="session-strip__speed is-up" title="Upload speed">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
                <strong>{up.value}</strong>
                <small>{up.unit}</small>
              </span>
              <span className="session-strip__speed is-down" title="Download speed">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M12 5v14M5 12l7 7 7-7" />
                </svg>
                <strong>{down.value}</strong>
                <small>{down.unit}</small>
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="session-strip__right">
        <div className="session-strip__server-row">
          <span className="session-strip__server-label">{isConnected ? 'Session' : 'Relay'}</span>
          <span className="session-strip__server-meta">
            <span className="session-strip__server-name" title={serverLabel}>
              {serverLabel}
            </span>
            <span
              className={`session-strip__dot ${isConnected ? 'is-connected' : hasPing ? 'is-ready' : ''}`}
              aria-hidden="true"
            />
            <span className="session-strip__server-stat">
              {isConnected ? (
                <SessionTimer seconds={connectedSeconds} />
              ) : hasPing ? (
                `${displayServer?.ping} ms`
              ) : (
                'Idle'
              )}
            </span>
          </span>
        </div>

        {isConnected && (
          <div className="session-strip__chart" aria-hidden="true">
            <div className="session-strip__yaxis">
              {ticks.map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
            <svg className="session-strip__svg" viewBox={`0 0 ${chartW} ${chartH}`} preserveAspectRatio="none">
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => (
                <line
                  key={frac}
                  x1="0"
                  y1={frac * chartH}
                  x2={chartW}
                  y2={frac * chartH}
                  className="session-strip__grid"
                />
              ))}
              <polyline fill="none" points={downPoints} className="session-strip__line is-down" />
              <polyline fill="none" points={upPoints} className="session-strip__line is-up" />
            </svg>
          </div>
        )}
      </div>
    </section>
  );
}
