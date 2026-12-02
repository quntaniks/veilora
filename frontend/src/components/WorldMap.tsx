import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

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
  isConnecting?: boolean;
  onSelectServer: (server: VPNServer) => void;
}

const ZOOM_LEVELS = [1, 1.35, 1.8, 2.3];
const BASE_VIEW_Y = 24;
const BASE_VIEW_HEIGHT = 568;
const MAP_ASPECT_RATIO = WORLD_MAP_WIDTH / BASE_VIEW_HEIGHT;
const ZOOM_DURATION_MS = 250;

type ViewBoxRect = [number, number, number, number];

function computeClampedTooltip(
  pinX: number,
  pinY: number,
  vx: number,
  vy: number,
  vw: number,
  vh: number,
  stageWidth: number,
  stageHeight: number,
  tipW: number,
  tipH: number,
) {
  const pctX = (pinX - vx) / vw;
  const pctY = (pinY - vy) / vh;
  const pxX = pctX * stageWidth;
  const pxY = pctY * stageHeight;
  const pad = 8;
  const clampedX = Math.max(tipW / 2 + pad, Math.min(Math.max(tipW / 2 + pad, stageWidth - tipW / 2 - pad), pxX));
  const showBelow = pxY < tipH + 20;
  const clampedY = showBelow ? Math.min(Math.max(pad, stageHeight - tipH - 18), pxY) : Math.max(tipH + 18, pxY);
  return {
    left: `${clampedX.toFixed(1)}px`,
    top: `${clampedY.toFixed(1)}px`,
    showBelow,
  };
}

export function WorldMap({
  servers,
  selectedServer,
  activeCountryCode,
  activeHostName,
  isConnected,
  isConnecting = false,
  onSelectServer,
}: WorldMapProps) {
  const [zoomIdx, setZoomIdx] = useState(0);
  const [panOffset, setPanOffset] = useState({ dx: 0, dy: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false,
  );
  const zoom = ZOOM_LEVELS[zoomIdx];
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startDx: number;
    startDy: number;
    moved: boolean;
  } | null>(null);
  const calloutRef = useRef<HTMLDivElement>(null);
  const hoverTipRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 960, height: 960 / MAP_ASPECT_RATIO });
  const [calloutSize, setCalloutSize] = useState({ width: 220, height: 52 });
  const [hoverTipSize, setHoverTipSize] = useState({ width: 230, height: 52 });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (ev: MediaQueryListEvent) => setReducedMotion(ev.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        setStageSize({ width, height });
      }
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const pickBestServer = (list: VPNServer[]): VPNServer | undefined => {
    if (list.length === 0) return undefined;
    return [...list].sort((a, b) => {
      const ap = a.ping > 0 ? a.ping : Number.MAX_SAFE_INTEGER;
      const bp = b.ping > 0 ? b.ping : Number.MAX_SAFE_INTEGER;
      if (ap !== bp) return ap - bp;
      return b.speed - a.speed;
    })[0];
  };

  // Group live servers by country code using Equirectangular coordinates matching WORLD_LAND_PATH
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
  const connectingCode = isConnecting ? selectedCode || activeCountryCode?.trim().toUpperCase() : '';
  const primaryCode = selectedCode || connectedCode;

  const primaryNode = useMemo(
    () => countryNodes.find((n) => n.code === primaryCode) ?? null,
    [countryNodes, primaryCode],
  );

  // Extract primitive coordinates so server refreshes with unchanged coordinates do not restart zoom animation
  const focusX = primaryNode?.x ?? WORLD_MAP_WIDTH / 2;
  const focusY = primaryNode?.y ?? BASE_VIEW_Y + BASE_VIEW_HEIGHT / 2;

  const targetRect = useMemo<ViewBoxRect>(() => {
    if (zoom <= 1) {
      return [0, BASE_VIEW_Y, WORLD_MAP_WIDTH, BASE_VIEW_HEIGHT];
    }
    const vw = WORLD_MAP_WIDTH / zoom;
    const vh = BASE_VIEW_HEIGHT / zoom;
    const cx = Math.max(vw / 2, Math.min(WORLD_MAP_WIDTH - vw / 2, focusX + panOffset.dx));
    const cy = Math.max(BASE_VIEW_Y + vh / 2, Math.min(BASE_VIEW_Y + BASE_VIEW_HEIGHT - vh / 2, focusY + panOffset.dy));
    return [cx - vw / 2, cy - vh / 2, vw, vh];
  }, [zoom, focusX, focusY, panOffset.dx, panOffset.dy]);

  const targetKey = targetRect.map((n) => n.toFixed(2)).join(',');
  const [animRect, setAnimRect] = useState<ViewBoxRect>(targetRect);
  const animRectRef = useRef<ViewBoxRect>(targetRect);
  const lastTargetKeyRef = useRef<string>(targetKey);

  useEffect(() => {
    if (reducedMotion || isDragging) {
      lastTargetKeyRef.current = targetKey;
      animRectRef.current = targetRect;
      return;
    }
    if (lastTargetKeyRef.current === targetKey) {
      return;
    }
    lastTargetKeyRef.current = targetKey;

    const start = animRectRef.current;
    const end = targetRect;
    if (start.every((v, idx) => Math.abs(v - end[idx]) < 0.05)) {
      animRectRef.current = end;
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / ZOOM_DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      const next: ViewBoxRect = [
        start[0] + (end[0] - start[0]) * eased,
        start[1] + (end[1] - start[1]) * eased,
        start[2] + (end[2] - start[2]) * eased,
        start[3] + (end[3] - start[3]) * eased,
      ];
      animRectRef.current = next;
      setAnimRect(next);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [targetKey, targetRect, reducedMotion, isDragging]);

  const [vx, vy, vw, vh] = reducedMotion || isDragging ? targetRect : animRect;
  const viewBox = `${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`;

  // Scale pattern and marker strokes in screen-space pixels using live animated zoom
  const effectiveZoom = WORLD_MAP_WIDTH / vw;
  const unitsPerPixel = vw / Math.max(1, stageSize.width);
  const dotSpacing = Math.max(3.6, Math.min(6.4, stageSize.width / 155));

  const hoveredNode = useMemo(
    () =>
      hoveredCode && hoveredCode !== primaryCode ? (countryNodes.find((n) => n.code === hoveredCode) ?? null) : null,
    [countryNodes, hoveredCode, primaryCode],
  );

  const calloutServer = useMemo(() => {
    if (!primaryNode) return null;
    if (selectedServer && selectedServer.countryShort?.trim().toUpperCase() === primaryNode.code) {
      return selectedServer;
    }
    return primaryNode.servers[0] ?? null;
  }, [primaryNode, selectedServer]);

  useLayoutEffect(() => {
    const el = calloutRef.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w > 0 && h > 0 && (Math.abs(w - calloutSize.width) > 2 || Math.abs(h - calloutSize.height) > 2)) {
      setCalloutSize({ width: w, height: h });
    }
  }, [primaryNode?.code, calloutServer?.hostName, stageSize.width, calloutSize.width, calloutSize.height]);

  useLayoutEffect(() => {
    const el = hoverTipRef.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w > 0 && h > 0 && (Math.abs(w - hoverTipSize.width) > 2 || Math.abs(h - hoverTipSize.height) > 2)) {
      setHoverTipSize({ width: w, height: h });
    }
  }, [hoveredNode?.code, stageSize.width, hoverTipSize.width, hoverTipSize.height]);

  const hoveredPlacement = useMemo(() => {
    if (!hoveredNode) return null;
    const pctX = ((hoveredNode.x - vx) / vw) * 100;
    const pctY = ((hoveredNode.y - vy) / vh) * 100;
    if (pctX < 0 || pctX > 100 || pctY < 0 || pctY > 100) return null;
    return {
      ...computeClampedTooltip(
        hoveredNode.x,
        hoveredNode.y,
        vx,
        vy,
        vw,
        vh,
        stageSize.width,
        stageSize.height,
        hoverTipSize.width,
        hoverTipSize.height,
      ),
      best: pickBestServer(hoveredNode.servers),
    };
  }, [hoveredNode, vx, vy, vw, vh, stageSize.width, stageSize.height, hoverTipSize.width, hoverTipSize.height]);

  const calloutPlacement = useMemo(() => {
    if (!primaryNode) return null;
    return computeClampedTooltip(
      primaryNode.x,
      primaryNode.y,
      vx,
      vy,
      vw,
      vh,
      stageSize.width,
      stageSize.height,
      calloutSize.width,
      calloutSize.height,
    );
  }, [primaryNode, vx, vy, vw, vh, stageSize.width, stageSize.height, calloutSize.width, calloutSize.height]);

  return (
    <div
      className="world-map"
      role="region"
      aria-label="Server location map"
      style={{ '--map-aspect': MAP_ASPECT_RATIO } as CSSProperties}
    >
      <div className="world-map__key">
        <span aria-hidden="true" />
        Relay locations · {countryNodes.length} {countryNodes.length === 1 ? 'country' : 'countries'}
      </div>

      <div className="world-map__controls" role="group" aria-label="Map zoom controls">
        <button
          type="button"
          className="world-map__zoom-btn"
          aria-label="Zoom out map"
          title="Zoom out"
          disabled={zoomIdx === 0}
          onClick={() => {
            setZoomIdx((i) => {
              const next = Math.max(0, i - 1);
              if (next === 0) setPanOffset({ dx: 0, dy: 0 });
              return next;
            });
          }}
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
          title="Zoom in"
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
            title="Reset zoom"
            onClick={() => {
              setZoomIdx(0);
              setPanOffset({ dx: 0, dy: 0 });
            }}
          >
            Reset
          </button>
        )}
      </div>

      <div
        className={`world-map__stage ${zoom > 1 ? 'is-pannable' : ''} ${isDragging ? 'is-dragging' : ''}`}
        ref={stageRef}
        onPointerDown={(e) => {
          if (zoom <= 1 || e.button !== 0) return;
          const target = e.target as HTMLElement | null;
          if (target?.closest('.world-map__callout, .world-map__pin-hit')) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            startDx: panOffset.dx,
            startDy: panOffset.dy,
            moved: false,
          };
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          const deltaPxX = e.clientX - drag.startX;
          const deltaPxY = e.clientY - drag.startY;
          if (!drag.moved && Math.hypot(deltaPxX, deltaPxY) > 4) {
            drag.moved = true;
            setIsDragging(true);
          }
          if (!drag.moved) return;
          const scaleX = vw / Math.max(1, stageSize.width);
          const scaleY = vh / Math.max(1, stageSize.height);
          const maxDx = Math.max(0, WORLD_MAP_WIDTH - vw / 2 - focusX);
          const minDx = Math.min(0, vw / 2 - focusX);
          const maxDy = Math.max(0, BASE_VIEW_Y + BASE_VIEW_HEIGHT - vh / 2 - focusY);
          const minDy = Math.min(0, BASE_VIEW_Y + vh / 2 - focusY);
          setPanOffset({
            dx: Math.max(minDx, Math.min(maxDx, drag.startDx - deltaPxX * scaleX)),
            dy: Math.max(minDy, Math.min(maxDy, drag.startDy - deltaPxY * scaleY)),
          });
        }}
        onPointerUp={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          dragRef.current = null;
          setIsDragging(false);
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerCancel={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          dragRef.current = null;
          setIsDragging(false);
        }}
      >
        <svg className="world-map__svg" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            {/* Adaptive dot pattern used as a land mask so ocean and dot gaps remain transparent */}
            <pattern
              id="veilora-dot-mask-pattern"
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform={`scale(${(unitsPerPixel * dotSpacing) / 8})`}
            >
              <circle cx="4" cy="4" r={effectiveZoom > 1.5 ? 1.55 : 1.75} fill="#ffffff" />
            </pattern>

            <mask
              id="veilora-land-dots-mask"
              maskUnits="userSpaceOnUse"
              maskContentUnits="userSpaceOnUse"
              x={0}
              y={0}
              width={WORLD_MAP_WIDTH}
              height={BASE_VIEW_Y + BASE_VIEW_HEIGHT}
            >
              <rect x="0" y="0" width={WORLD_MAP_WIDTH} height={BASE_VIEW_Y + BASE_VIEW_HEIGHT} fill="#000000" />
              <path d={WORLD_LAND_PATH} fill="url(#veilora-dot-mask-pattern)" fillRule="evenodd" />
            </mask>

            <linearGradient id="veilora-continent-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" className="world-map__grad-start" />
              <stop offset="55%" className="world-map__grad-mid" />
              <stop offset="100%" className="world-map__grad-end" />
            </linearGradient>

            <linearGradient id="veilora-sweep-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--accent-cyan)" stopOpacity="0" />
              <stop offset="46%" stopColor="var(--accent-cyan)" stopOpacity="0.18" />
              <stop offset="50%" stopColor="var(--accent)" stopOpacity="0.55" />
              <stop offset="54%" stopColor="var(--accent-cyan)" stopOpacity="0.18" />
              <stop offset="100%" stopColor="var(--accent-cyan)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Continents rendered purely through the dot mask with tonal depth + one-shot entrance sweep */}
          <g mask="url(#veilora-land-dots-mask)">
            <rect
              x="0"
              y="0"
              width={WORLD_MAP_WIDTH}
              height={BASE_VIEW_Y + BASE_VIEW_HEIGHT}
              fill="url(#veilora-continent-grad)"
            />
            <rect
              x={-WORLD_MAP_WIDTH}
              y="0"
              width={WORLD_MAP_WIDTH * 2}
              height={BASE_VIEW_Y + BASE_VIEW_HEIGHT}
              fill="url(#veilora-sweep-grad)"
              className="world-map__sweep"
            />
          </g>

          {countryNodes.map((node) => {
            const isSelected = node.code === selectedCode;
            const isActive = node.code === connectedCode;
            const isPinConnecting = node.code === connectingCode && !isActive;
            const isHovered = node.code === hoveredCode;
            return (
              <g
                key={node.code}
                className={`world-map__pin ${isSelected ? 'is-selected' : ''} ${isActive ? 'is-active' : ''} ${isPinConnecting ? 'is-connecting' : ''} ${isHovered ? 'is-hovered' : ''}`}
                transform={`translate(${node.x}, ${node.y}) scale(${unitsPerPixel * 0.78})`}
                onClick={() => {
                  const best = pickBestServer(node.servers);
                  if (best) onSelectServer(best);
                }}
              >
                {(isSelected || isActive) && (
                  <circle
                    r={12}
                    className="world-map__ripple"
                    key={isActive ? `active-${node.code}` : `selected-${node.code}`}
                  />
                )}
                {isPinConnecting && <circle r={17} className="world-map__pin-connecting-ring" />}
                <circle r={19} className={`world-map__pin-ring ${isActive ? 'is-visible' : ''}`} />
                {isSelected && !isActive && <circle r={16} className="world-map__pin-halo" />}
                {isHovered && !isSelected && !isActive && <circle r={15} className="world-map__pin-hover-halo" />}
                {!isSelected && !isActive && !isHovered && <circle r={12} className="world-map__pin-avail-halo" />}
                <circle r={isSelected || isActive ? 8 : isHovered ? 7.5 : 6.5} className="world-map__pin-core" />
              </g>
            );
          })}
        </svg>

        {/* Accessible country marker buttons overlay for keyboard navigation */}
        <div className="world-map__a11y-pins">
          {countryNodes.map((node) => {
            const isSelected = node.code === selectedCode;
            const isActive = node.code === connectedCode;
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

        {/* Hover / focus tooltip for non-selected pins */}
        {hoveredNode && hoveredPlacement && (
          <div
            ref={hoverTipRef}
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
            ref={calloutRef}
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
