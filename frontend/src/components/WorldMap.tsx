import { useEffect, useMemo, useRef, useState } from 'react';

import type { VPNServer } from '@/context/VPNStateContext';

import { COUNTRY_PIN_COORDS } from '../../../vpn-mobile/constants/worldSvg';

import { OfficialFlag } from './OfficialFlag';
import { OrbitalGlobe } from './OrbitalGlobe';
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

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const locations = Object.keys(COUNTRY_PIN_COORDS)
  .map((code) => ({
    code,
    label: regionNames.of(code) || code,
  }))
  .sort((a, b) => a.label.localeCompare(b.label));

export function WorldMap({
  servers,
  selectedServer,
  activeCountryCode,
  activeHostName,
  isConnected,
  isConnecting = false,
  onSelectServer,
}: WorldMapProps) {
  const [originCode, setOriginCode] = useState(() => sessionStorage.getItem('veilora.map.origin') || '');
  const [showOrigin, setShowOrigin] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupFailed, setLookupFailed] = useState(false);
  const lookup = useRef<AbortController | null>(null);
  useEffect(() => {
    if (isConnected || isConnecting) lookup.current?.abort();
    return () => lookup.current?.abort();
  }, [isConnected, isConnecting]);
  function chooseOrigin(code: string) {
    setLookupFailed(false);
    sessionStorage.setItem('veilora.map.origin', code);
    setOriginCode(code);
    setShowOrigin(false);
  }
  async function detectOrigin() {
    if (isConnected || isConnecting || lookingUp) return;
    const controller = new AbortController();
    lookup.current = controller;
    setLookingUp(true);
    setLookupFailed(false);
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch('https://ipapi.co/country/', {
        signal: controller.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      const code = (await res.text()).trim().toUpperCase();
      if (!res.ok || !COUNTRY_PIN_COORDS[code]) throw new Error('Unknown location');
      if (!controller.signal.aborted) chooseOrigin(code);
    } catch {
      setLookupFailed(true);
    } finally {
      clearTimeout(timeout);
      setLookingUp(false);
    }
  }
  const pickBestServer = (list: VPNServer[]): VPNServer | undefined => {
    if (list.length === 0) return undefined;
    return [...list].sort((a, b) => {
      const ap = a.ping > 0 ? a.ping : Number.MAX_SAFE_INTEGER;
      const bp = b.ping > 0 ? b.ping : Number.MAX_SAFE_INTEGER;
      if (ap !== bp) return ap - bp;
      return b.speed - a.speed;
    })[0];
  };

  const selectedCode = selectedServer?.countryShort?.trim().toUpperCase() || '';
  const connectedCode = isConnected ? activeCountryCode?.trim().toUpperCase() : '';
  const connectingCode = isConnecting ? selectedCode || activeCountryCode?.trim().toUpperCase() : '';
  const primaryCode = isConnected ? connectedCode : connectingCode || selectedCode;

  const countryNodes = useMemo(() => {
    const map = new Map<string, { code: string; name: string; servers: VPNServer[] }>();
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
          servers: [],
        };
        map.set(code, entry);
      }
      entry.servers.push(s);
    }
    return [...map.values()];
  }, [servers]);

  const primaryNode = useMemo(
    () => countryNodes.find((n) => n.code === primaryCode) ?? null,
    [countryNodes, primaryCode],
  );

  const calloutServer = useMemo(() => {
    if (!primaryNode) return null;
    if (isConnected) return primaryNode.servers.find((s) => s.hostName === activeHostName) ?? null;
    if (selectedServer && selectedServer.countryShort?.trim().toUpperCase() === primaryNode.code) {
      return selectedServer;
    }
    return primaryNode.servers[0] ?? null;
  }, [primaryNode, selectedServer, isConnected, activeHostName]);

  return (
    <div className="world-map" role="region" aria-label="Server location map">
      <div className="world-map__key">
        <span aria-hidden="true" />
        Relay locations · {countryNodes.length} {countryNodes.length === 1 ? 'country' : 'countries'}
      </div>

      <div
        className="world-map__origin"
        onKeyDown={(e) => {
          if (e.key === 'Escape') setShowOrigin(false);
        }}
      >
        <button
          type="button"
          className="world-map__origin-trigger"
          aria-expanded={showOrigin}
          onClick={() => setShowOrigin(!showOrigin)}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="8" />
            <circle cx="12" cy="12" r="3" />
            <path d="M12 1v3m0 16v3M1 12h3m16 0h3" />
          </svg>
          <span>{originCode ? regionNames.of(originCode) : 'Choose origin'}</span>
        </button>
        {primaryNode && calloutServer && (
          <>
            <svg
              className="world-map__direction"
              width="36"
              height="16"
              viewBox="0 0 36 16"
              fill="none"
              aria-hidden="true"
            >
              <path d="M1 8H34M28 2L34 8L28 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <div className="world-map__callout" key={primaryNode.code}>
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
              {!isConnected && primaryNode.servers.length > 1 && (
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
          </>
        )}
        {showOrigin && (
          <div className="world-map__origin-menu">
            <label>
              Starting country
              <select
                aria-label="Starting country for the map"
                disabled={lookingUp}
                value={originCode}
                onChange={(e) => chooseOrigin(e.target.value)}
              >
                <option value="">Choose country</option>
                {locations.map(({ code, label }) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {!isConnected && !isConnecting && (
              <button
                type="button"
                disabled={lookingUp}
                title="Estimate your country by sharing your IP with ipapi.co"
                onClick={detectOrigin}
              >
                {lookingUp ? 'Locating...' : 'Detect using IP'}
              </button>
            )}
            {lookupFailed && !isConnected && !isConnecting && <span role="status">Choose manually</span>}
            {!isConnected && !isConnecting && <small>Detection shares your IP with ipapi.co.</small>}
          </div>
        )}
      </div>
      <OrbitalGlobe
        origin={originCode}
        destination={primaryCode}
        state={isConnected ? 'live' : isConnecting ? 'pending' : 'preview'}
        nodes={countryNodes}
        pick={(code) => {
          const best = pickBestServer(countryNodes.find((n) => n.code === code)?.servers ?? []);
          if (best) onSelectServer(best);
        }}
      />
    </div>
  );
}
