import { useMemo, useState } from 'react';

import { COUNTRY_PIN_COORDS, WORLD_LAND_PATH, WORLD_MAP_WIDTH } from '@/constants/worldMap';
import type { VPNServer } from '@/context/VPNStateContext';

import { OfficialFlag } from './OfficialFlag';

import './WorldMap.css';

interface WorldMapProps {
  servers: VPNServer[];
  selectedServer: VPNServer | null;
  activeCountryCode: string;
  activeHostName: string;
  isConnected: boolean;
  onSelectServer: (server: VPNServer) => void;
}

const ZOOM_LEVELS = [1, 1.35, 1.8, 2.3];
const BASE_VIEW_Y = 24;
const BASE_VIEW_HEIGHT = 568;

export function WorldMap({
  servers,
  selectedServer,
  activeCountryCode,
  activeHostName,
  isConnected,
  onSelectServer,
}: WorldMapProps) {
  const [zoomIdx, setZoomIdx] = useState(0);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const zoom = ZOOM_LEVELS[zoomIdx];

  const pickBestServer = (list: VPNServer[]): VPNServer | undefined => {
    if (list.length === 0) return undefined;
    return [...list].sort((a, b) => {
      const ap = a.ping > 0 ? a.ping : Number.MAX_SAFE_INTEGER;
      const bp = b.ping > 0 ? b.ping : Number.MAX_SAFE_INTEGER;
      if (ap !== bp) return ap - bp;
      return b.speed - a.speed;
    })[0];
  };

  // Group live servers by country code using Natural Earth coordinates
  const countryNodes = useMemo(() => {
    const map = new Map<string, { code: string; name: string; x: number; y: number; servers: VPNServer[] }>();
    for (const s of servers) {
      const code = s.countryShort?.trim().toUpperCase();
      if (!code) continue;
      const coord = COUNTRY_PIN_COORDS[code];
      if (!coord) continue;
      let entry = map.get(code);
      if (!entry) {
        entry = {
          code,
          name: s.countryLong || coord.name,
          x: coord.x,
          y: coord.y,
          servers: [],
        };
        map.set(code, entry);
      }
      entry.servers.push(s);
    }
    return [...map.values()];
  }, [servers]);

  const selectedCode = selectedServer?.countryShort?.trim().toUpperCase() || '';
  const connectedCode = isConnected ? activeCountryCode?.trim().toUpperCase() : '';
  const primaryCode = selectedCode || connectedCode;

  const primaryNode = useMemo(
    () => countryNodes.find((n) => n.code === primaryCode) ?? null,
    [countryNodes, primaryCode],
  );

  // Center viewBox on the primary node when zoomed in; crop excess Antarctica at 1x
  const viewBox = useMemo(() => {
    if (zoom <= 1 || !primaryNode) {
      return `0 ${BASE_VIEW_Y} ${WORLD_MAP_WIDTH} ${BASE_VIEW_HEIGHT}`;
    }
    const vw = WORLD_MAP_WIDTH / zoom;
    const vh = BASE_VIEW_HEIGHT / zoom;
    const cx = Math.max(vw / 2, Math.min(WORLD_MAP_WIDTH - vw / 2, primaryNode.x));
    const cy = Math.max(BASE_VIEW_Y + vh / 2, Math.min(BASE_VIEW_Y + BASE_VIEW_HEIGHT - vh / 2, primaryNode.y));
    return `${(cx - vw / 2).toFixed(1)} ${(cy - vh / 2).toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`;
  }, [zoom, primaryNode]);

  const hoveredNode = useMemo(
    () =>
      hoveredCode && hoveredCode !== primaryCode ? (countryNodes.find((n) => n.code === hoveredCode) ?? null) : null,
    [countryNodes, hoveredCode, primaryCode],
  );

  const hoveredPlacement = useMemo(() => {
    if (!hoveredNode) return null;
    const [vx, vy, vw, vh] = viewBox.split(' ').map(Number);
    const pctX = ((hoveredNode.x - vx) / vw) * 100;
    const pctY = ((hoveredNode.y - vy) / vh) * 100;
    if (pctX < 0 || pctX > 100 || pctY < 0 || pctY > 100) return null;
    const clampedX = Math.max(14, Math.min(86, pctX));
    const clampedY = Math.max(16, Math.min(84, pctY));
    return {
      left: `${clampedX}%`,
      top: `${clampedY}%`,
      showBelow: pctY < 26,
      best: pickBestServer(hoveredNode.servers),
    };
  }, [hoveredNode, viewBox]);

  const calloutPlacement = useMemo(() => {
    if (!primaryNode) return null;
    const [vx, vy, vw, vh] = viewBox.split(' ').map(Number);
    const pctX = ((primaryNode.x - vx) / vw) * 100;
    const pctY = ((primaryNode.y - vy) / vh) * 100;
    const clampedX = Math.max(16, Math.min(84, pctX));
    const clampedY = Math.max(18, Math.min(82, pctY));
    const showBelow = pctY < 28;
    return { left: `${clampedX}%`, top: `${clampedY}%`, showBelow };
  }, [primaryNode, viewBox]);

  const calloutServer = useMemo(() => {
    if (!primaryNode) return null;
    if (selectedServer && selectedServer.countryShort?.trim().toUpperCase() === primaryNode.code) {
      return selectedServer;
    }
    return primaryNode.servers[0] ?? null;
  }, [primaryNode, selectedServer]);

  return (
    <div className="world-map" role="region" aria-label="Server location map">
      <div className="world-map__controls" role="group" aria-label="Map zoom controls">
        <button
          type="button"
          className="world-map__zoom-btn"
          aria-label="Zoom out map"
          disabled={zoomIdx === 0}
          onClick={() => setZoomIdx((i) => Math.max(0, i - 1))}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 12h14" />
          </svg>
        </button>
        <div className="world-map__zoom-ticks" aria-hidden="true">
          {ZOOM_LEVELS.map((_, i) => (
            <span key={i} className={`world-map__zoom-tick ${i === zoomIdx ? 'is-active' : ''}`} />
          ))}
        </div>
        <button
          type="button"
          className="world-map__zoom-btn"
          aria-label="Zoom in map"
          disabled={zoomIdx === ZOOM_LEVELS.length - 1}
          onClick={() => setZoomIdx((i) => Math.min(ZOOM_LEVELS.length - 1, i + 1))}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
        {zoomIdx > 0 && (
          <button
            type="button"
            className="world-map__zoom-btn world-map__zoom-btn--reset"
            aria-label="Reset map zoom"
            onClick={() => setZoomIdx(0)}
          >
            Reset
          </button>
        )}
      </div>

      <div className="world-map__stage">
        <svg className="world-map__svg" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <pattern id="veilora-dot-field" width="11" height="11" patternUnits="userSpaceOnUse">
              <circle cx="5.5" cy="5.5" r="2.2" className="world-map__dot" />
            </pattern>
          </defs>

          <path d={WORLD_LAND_PATH} fill="url(#veilora-dot-field)" fillRule="evenodd" />

          {countryNodes.map((node) => {
            const isSelected = node.code === selectedCode;
            const isActive = node.code === connectedCode;
            return (
              <g
                key={node.code}
                className={`world-map__pin ${isSelected ? 'is-selected' : ''} ${isActive ? 'is-active' : ''}`}
                transform={`translate(${node.x}, ${node.y})`}
                onClick={() => {
                  const best = pickBestServer(node.servers);
                  if (best) onSelectServer(best);
                }}
              >
                {isActive && <circle r={19} className="world-map__pin-ring" />}
                {isSelected && !isActive && <circle r={16} className="world-map__pin-halo" />}
                {!isSelected && !isActive && <circle r={12} className="world-map__pin-avail-halo" />}
                <circle r={isSelected || isActive ? 8 : 6.5} className="world-map__pin-core" />
              </g>
            );
          })}
        </svg>

        {/* Accessible country marker buttons overlay for keyboard navigation */}
        <div className="world-map__a11y-pins">
          {countryNodes.map((node) => {
            const isSelected = node.code === selectedCode;
            const isActive = node.code === connectedCode;
            const [vx, vy, vw, vh] = viewBox.split(' ').map(Number);
            const left = ((node.x - vx) / vw) * 100;
            const top = ((node.y - vy) / vh) * 100;
            if (left < 0 || left > 100 || top < 0 || top > 100) return null;
            return (
              <button
                key={node.code}
                type="button"
                className={`world-map__pin-hit ${isSelected ? 'is-selected' : ''} ${isActive ? 'is-active' : ''}`}
                style={{ left: `${left}%`, top: `${top}%` }}
                aria-label={`${node.name} (${node.servers.length} ${node.servers.length === 1 ? 'relay' : 'relays'})${isActive ? ', connected' : isSelected ? ', selected' : ''}`}
                onMouseEnter={() => setHoveredCode(node.code)}
                onMouseLeave={() => setHoveredCode((c) => (c === node.code ? null : c))}
                onFocus={() => setHoveredCode(node.code)}
                onBlur={() => setHoveredCode((c) => (c === node.code ? null : c))}
                onClick={() => {
                  const best = pickBestServer(node.servers);
                  if (best) onSelectServer(best);
                }}
              />
            );
          })}
        </div>

        {/* Hover preview tooltip for non-selected pins */}
        {hoveredNode && hoveredPlacement && (
          <div
            className={`world-map__hover-tip ${hoveredPlacement.showBelow ? 'is-below' : ''}`}
            style={{ left: hoveredPlacement.left, top: hoveredPlacement.top }}
            role="tooltip"
          >
            <OfficialFlag code={hoveredNode.code} title={hoveredNode.name} />
            <div className="world-map__callout-text">
              <span className="world-map__callout-title">
                {hoveredNode.name} · {hoveredNode.servers.length}{' '}
                {hoveredNode.servers.length === 1 ? 'relay' : 'relays'}
                {hoveredPlacement.best && hoveredPlacement.best.ping > 0 ? ` · ${hoveredPlacement.best.ping} ms` : ''}
              </span>
              <span className="world-map__callout-sub">Click to filter list &amp; select fastest relay</span>
            </div>
          </div>
        )}

        {/* Single primary callout clamped inside map bounds */}
        {primaryNode && calloutPlacement && calloutServer && (
          <div
            className={`world-map__callout ${calloutPlacement.showBelow ? 'is-below' : ''}`}
            style={{ left: calloutPlacement.left, top: calloutPlacement.top }}
          >
            <OfficialFlag code={primaryNode.code} title={primaryNode.name} />
            <div className="world-map__callout-text">
              <span className="world-map__callout-title">
                {primaryNode.name}
                {connectedCode === primaryNode.code && activeHostName ? ' · Connected' : ''}
              </span>
              <span className="world-map__callout-sub">
                {calloutServer.hostName}
                {calloutServer.ping > 0 ? ` · ${calloutServer.ping} ms` : ''}
              </span>
            </div>
            {primaryNode.servers.length > 1 && (
              <button
                type="button"
                className="world-map__callout-cycle"
                aria-label={`Next relay in ${primaryNode.name}`}
                title={`Switch among ${primaryNode.servers.length} relays in ${primaryNode.name}`}
                onClick={() => {
                  const idx = primaryNode.servers.findIndex((s) => s.hostName === calloutServer.hostName);
                  const next = primaryNode.servers[(idx + 1) % primaryNode.servers.length];
                  if (next) onSelectServer(next);
                }}
              >
                {primaryNode.servers.findIndex((s) => s.hostName === calloutServer.hostName) + 1}/
                {primaryNode.servers.length}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
