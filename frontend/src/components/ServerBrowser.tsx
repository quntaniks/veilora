import { Icon, Spinner } from '@blueprintjs/core';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';

import { type VPNServer, useVPNState } from '@/context/VPNStateContext';

import { OfficialFlag } from './OfficialFlag';

import './ServerBrowser.css';

interface ServerBrowserProps {
  searchInputRef?: RefObject<HTMLInputElement>;
  countryCode?: string;
  onClearCountry?: () => void;
  onSelectServer?: (server: VPNServer) => void;
}

type FilterMode = 'all' | 'favorites';

function formatSpeedShort(bps: number): string {
  if (!bps || bps <= 0) return '—';
  if (bps >= 1_000_000_000) return `${(bps / 1_000_000_000).toFixed(1)} Gbps`;
  if (bps >= 1_000_000) return `${Math.round(bps / 1_000_000)} Mbps`;
  return `${Math.round(bps / 1_000)} Kbps`;
}

export function ServerBrowser({
  searchInputRef,
  countryCode = '',
  onClearCountry,
  onSelectServer,
}: ServerBrowserProps) {
  const {
    servers,
    serversLoading,
    serversError,
    selectedServer,
    setSelectedServer,
    favorites,
    toggleFavorite,
    isFavorite,
    vpnInfo,
    isConnected,
    loadServers,
  } = useVPNState();

  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    const host = selectedServer?.hostName;
    if (!host) return;
    rowRefs.current[host]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedServer?.hostName, countryCode]);

  const recommendations = useMemo(() => {
    if (servers.length === 0) return [];
    const withPing = servers.filter((s) => s.ping > 0).sort((a, b) => a.ping - b.ping);
    const lowestLatency = withPing[0] ?? servers[0];
    const fastest = [...servers]
      .filter((s) => s.hostName !== lowestLatency.hostName)
      .sort((a, b) => b.speed - a.speed)[0];
    const list: { server: VPNServer; reason: string }[] = [];
    if (lowestLatency) {
      list.push({ server: lowestLatency, reason: 'Lowest latency' });
    }
    if (fastest) {
      list.push({ server: fastest, reason: 'Highest reported speed' });
    }
    return list;
  }, [servers]);

  const normalizedCountry = countryCode.trim().toUpperCase();

  const filteredServers = useMemo(() => {
    let list = servers;
    if (normalizedCountry) {
      list = list.filter((s) => s.countryShort?.trim().toUpperCase() === normalizedCountry);
    }
    if (filterMode === 'favorites') {
      list = list.filter((s) => favorites.includes(s.hostName));
    }
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter((s) =>
        `${s.countryLong} ${s.countryShort} ${s.hostName} ${s.ip} ${s.operator}`.toLowerCase().includes(q),
      );
    }
    return list;
  }, [servers, normalizedCountry, filterMode, favorites, query]);

  const groups = useMemo(() => {
    const countries = new Map<string, VPNServer[]>();
    for (const server of filteredServers) {
      const code = server.countryShort?.trim().toUpperCase() || server.countryLong || 'Other';
      const list = countries.get(code) ?? [];
      list.push(server);
      countries.set(code, list);
    }
    return [...countries].sort(([, a], [, b]) => (a[0].countryLong || '').localeCompare(b[0].countryLong || ''));
  }, [filteredServers]);

  const activeCountryName = useMemo(() => {
    if (!normalizedCountry) return '';
    const match = servers.find((s) => s.countryShort?.trim().toUpperCase() === normalizedCountry);
    return match?.countryLong || normalizedCountry;
  }, [servers, normalizedCountry]);

  const handlePick = (server: VPNServer) => {
    const code = server.countryShort?.trim().toUpperCase();
    if (code) setExpanded((prev) => ({ ...prev, [code]: true }));
    setSelectedServer(server);
    onSelectServer?.(server);
  };

  const showRecommendations =
    servers.length > 1 &&
    !normalizedCountry &&
    filterMode === 'all' &&
    query.trim() === '' &&
    recommendations.length > 0;
  const singleLowestLatency = servers.length === 1;

  return (
    <aside className="server-browser" aria-label="Server browser">
      <div className="server-browser__top">
        <div className="server-browser__search">
          <Icon icon="search" size={14} className="server-browser__search-icon" />
          <input
            ref={searchInputRef}
            type="text"
            className="server-browser__input"
            aria-label="Search servers"
            placeholder="Search servers"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="server-browser__clear"
              aria-label="Clear search"
              onClick={() => setQuery('')}
            >
              <Icon icon="cross" size={12} />
            </button>
          )}
        </div>

        <div className="server-browser__filters" role="group" aria-label="Server filters">
          <button
            type="button"
            className={`server-browser__filter-btn ${filterMode === 'all' && !normalizedCountry ? 'is-active' : ''}`}
            aria-pressed={filterMode === 'all' && !normalizedCountry}
            title="Show all available VPN servers"
            onClick={() => {
              setFilterMode('all');
              onClearCountry?.();
            }}
          >
            All ({servers.length})
          </button>
          <button
            type="button"
            className={`server-browser__filter-btn ${filterMode === 'favorites' ? 'is-active' : ''}`}
            aria-pressed={filterMode === 'favorites'}
            title="Show your starred favorite servers"
            onClick={() => setFilterMode('favorites')}
          >
            Favorites ({favorites.length})
          </button>
          <button
            type="button"
            className="server-browser__refresh-btn"
            aria-label="Refresh server list"
            title="Refresh server list"
            disabled={serversLoading}
            onClick={() => loadServers(true)}
          >
            <Icon icon="refresh" size={12} />
          </button>
        </div>
      </div>

      <div className="server-browser__scroll">
        {showRecommendations && (
          <section className="server-browser__recs" aria-label="Recommended servers">
            <h2 className="server-browser__section-title">Recommended</h2>
            <div className="server-browser__rec-grid">
              {recommendations.map(({ server, reason }) => {
                const isSelected = selectedServer?.hostName === server.hostName;
                const isActive =
                  isConnected && (vpnInfo.serverHostName === server.hostName || vpnInfo.serverIP === server.ip);
                return (
                  <button
                    key={server.hostName}
                    type="button"
                    className={`server-rec-card ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => handlePick(server)}
                  >
                    <div className="server-rec-card__head">
                      <OfficialFlag code={server.countryShort} title={server.countryLong} />
                      <span className="server-rec-card__country">{server.countryLong || server.countryShort}</span>
                      {isActive && <span className="server-badge-connected">Connected</span>}
                    </div>
                    <span className="server-rec-card__reason">{reason}</span>
                    <span className="server-rec-card__meta">
                      {server.ping > 0 ? `${server.ping} ms` : '—'} · {formatSpeedShort(server.speed)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section className="server-browser__list-section" aria-label="Locations">
          <div className="server-browser__locations-head">
            <h2 className="server-browser__section-title">Locations</h2>
          </div>

          {normalizedCountry && (
            <button
              type="button"
              className="server-browser__country-chip"
              title="Showing relays for selected map country — click to show all countries"
              onClick={() => onClearCountry?.()}
            >
              <OfficialFlag code={normalizedCountry} title={activeCountryName} />
              <span className="server-browser__country-chip-label">{activeCountryName}</span>
              <span className="server-browser__country-chip-count">({filteredServers.length})</span>
              <Icon icon="cross" size={11} />
            </button>
          )}

          {serversError && servers.length > 0 && <p role="alert">Refresh failed. Showing the previous server list.</p>}
          {serversLoading && servers.length === 0 ? (
            <div className="server-browser__state">
              <Spinner size={18} />
              <span>Loading servers…</span>
            </div>
          ) : serversError && servers.length === 0 ? (
            <div className="server-browser__state server-browser__state--error" role="alert">
              <span>{serversError}</span>
              <button type="button" className="server-browser__action-btn" onClick={() => loadServers(true)}>
                Retry
              </button>
            </div>
          ) : filteredServers.length === 0 ? (
            <div className="server-browser__state">
              {query.trim() ? (
                <>
                  <span>No servers match your search</span>
                  <button type="button" className="server-browser__action-btn" onClick={() => setQuery('')}>
                    Clear search
                  </button>
                </>
              ) : filterMode === 'favorites' ? (
                <span>Star a server to add it to Favorites.</span>
              ) : (
                <span>No servers available.</span>
              )}
            </div>
          ) : (
            <div className="server-browser__list">
              {groups.map(([code, relays]) => {
                const country = relays[0].countryLong || code;
                const selected = relays.some((s) => selectedServer?.hostName === s.hostName);
                const active = isConnected && relays.some((s) => s.hostName === vpnInfo.serverHostName);
                const flat = Boolean(normalizedCountry || query.trim() || filterMode === 'favorites');
                const open = flat || (expanded[code] ?? active);
                return (
                  <div key={code} className="relay-group">
                    {!flat && (
                      <button
                        className="relay-group__toggle"
                        type="button"
                        aria-expanded={open}
                        onClick={() => setExpanded((prev) => ({ ...prev, [code]: !open }))}
                      >
                        <OfficialFlag code={code} title={country} />
                        <span>{country}</span>
                        {(selected || active) && <i aria-label={active ? 'Connected' : 'Selected'} />}
                        <small>{relays.length}</small>
                        <Icon icon={open ? 'chevron-up' : 'chevron-down'} size={14} />
                      </button>
                    )}
                    {open && (
                      <div role="list" aria-label={country}>
                        {relays.map((server) => {
                          const isSelected = selectedServer?.hostName === server.hostName;
                          const isActive =
                            isConnected &&
                            (vpnInfo.serverHostName === server.hostName || vpnInfo.serverIP === server.ip);
                          const starred = isFavorite(server.hostName);
                          return (
                            <div
                              key={server.hostName}
                              ref={(el) => {
                                rowRefs.current[server.hostName] = el;
                              }}
                              role="listitem"
                              className={`server-row ${isSelected ? 'is-selected' : ''} ${isActive ? 'is-connected' : ''}`}
                            >
                              <button
                                type="button"
                                className="server-row__main"
                                title={`${server.countryLong} · ${server.hostName} (${server.ip})${server.ping > 0 ? ` · ${server.ping} ms` : ''} · Click to target`}
                                onClick={() => handlePick(server)}
                              >
                                {flat && <OfficialFlag code={server.countryShort} title={server.countryLong} />}
                                <div className="server-row__info">
                                  <div className="server-row__title-line">
                                    <span className="server-row__country">
                                      {flat ? server.countryLong || server.countryShort : server.hostName}
                                    </span>
                                    {isActive && <span className="server-badge-connected">Connected</span>}
                                  </div>
                                  <span className="server-row__sub">
                                    {flat ? server.hostName : formatSpeedShort(server.speed)}
                                    {server.ping > 0 ? ` · ${server.ping} ms` : ''}
                                    {singleLowestLatency && server.ping > 0 ? ' · Lowest reported latency' : ''}
                                  </span>
                                </div>
                              </button>

                              <button
                                type="button"
                                className={`server-row__star ${starred ? 'is-starred' : ''}`}
                                aria-label={
                                  starred
                                    ? `Remove ${server.hostName} from favorites`
                                    : `Add ${server.hostName} to favorites`
                                }
                                aria-pressed={starred}
                                onClick={() => toggleFavorite(server.hostName)}
                              >
                                <svg
                                  width="14"
                                  height="14"
                                  viewBox="0 0 24 24"
                                  fill={starred ? 'currentColor' : 'none'}
                                  stroke="currentColor"
                                  strokeWidth="1.8"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                </svg>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
