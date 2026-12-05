import { Dialog, Icon, Spinner } from '@blueprintjs/core';
import NumberFlow from '@number-flow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { AppTab } from '@/components/Navigation';
import { OfficialFlag } from '@/components/OfficialFlag';
import { ServerBrowser } from '@/components/ServerBrowser';
import { SessionStrip } from '@/components/SessionStrip';
import { SessionTimer } from '@/components/SessionTimer';
import { WorldMap } from '@/components/WorldMap';
import { useProxyState } from '@/context/ProxyStateContext';
import { useVPNState } from '@/context/VPNStateContext';
import { RequestLog } from '@/RequestLog';
import { StartProxy, StopProxy } from 'wails/go/app/App';

import './index.css';

function vpnHeadline(state: string, isConnected: boolean): string {
  if (isConnected) return 'Connected';
  switch (state) {
    case 'preparing':
    case 'connecting':
    case 'reconnecting':
      return 'Connecting';
    case 'disconnecting':
      return 'Disconnecting';
    case 'error':
      return 'Connection failed';
    default:
      return 'Ready to connect';
  }
}

export function Overview({ onNavigate }: { onNavigate: (tab: AppTab) => void }) {
  const { proxyState, proxyError, clearProxyError, sessionBlocks } = useProxyState();
  const {
    vpnInfo,
    vpnState,
    engine,
    setEngine,
    isConnected,
    isTransitioning,
    connectedSeconds,
    uploadBps,
    downloadBps,
    trafficHistory,
    servers,
    selectedServer,
    setSelectedServer,
    autoSelect,
    vpnError,
    clearVpnError,
    connectVPN,
    disconnectVPN,
  } = useVPNState();

  const [proxyPendingAction, setProxyPendingAction] = useState<{
    action: 'starting' | 'stopping';
    fromState: typeof proxyState;
  } | null>(null);
  const [localProxyError, setLocalProxyError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [mapCountryFilter, setMapCountryFilter] = useState('');

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const drawerSearchInputRef = useRef<HTMLInputElement | null>(null);
  const drawerOpenerRef = useRef<HTMLButtonElement | null>(null);

  const isProxyActive = proxyState === 'on';
  const isProxyPendingLocal = proxyPendingAction !== null && proxyPendingAction.fromState === proxyState;
  const isProxyLoading = proxyState === 'loading' || isProxyPendingLocal;
  const activeProxyPendingKind = isProxyLoading ? (proxyPendingAction?.action ?? null) : null;
  const effectiveProxyError = isProxyLoading ? null : localProxyError || proxyError;
  const effectiveVpnError = isConnected || isTransitioning ? null : vpnError;

  const needsAdmin = effectiveVpnError?.includes('administrator privileges are required');

  const matchedActiveServer = useMemo(() => {
    if (!isConnected) return null;
    return (
      servers.find(
        (s) =>
          (vpnInfo.serverHostName && s.hostName === vpnInfo.serverHostName) ||
          (vpnInfo.serverIP && s.ip === vpnInfo.serverIP),
      ) ?? null
    );
  }, [isConnected, servers, vpnInfo.serverHostName, vpnInfo.serverIP]);

  const handleProxyToggle = (next: boolean) => {
    if (isProxyLoading) return;
    setLocalProxyError(null);
    clearProxyError();
    setProxyPendingAction({ action: next ? 'starting' : 'stopping', fromState: proxyState });
    const action = next ? StartProxy() : StopProxy();
    action.catch((err) => {
      setProxyPendingAction(null);
      const message = `${next ? 'Failed to enable Ad Shield' : 'Failed to pause Ad Shield'}: ${String(err)}`;
      setLocalProxyError(message);
    });
  };

  const handlePowerClick = () => {
    if (isTransitioning) return;
    if (isConnected) {
      disconnectVPN().catch(() => {});
    } else {
      connectVPN().catch(() => {});
    }
  };

  const openServerDrawer = useCallback((opener?: HTMLButtonElement | null) => {
    if (opener) {
      drawerOpenerRef.current = opener;
    }
    setDrawerOpen(true);
  }, []);

  const closeServerDrawer = useCallback(() => {
    setDrawerOpen(false);
    window.requestAnimationFrame(() => {
      drawerOpenerRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const timer = window.setTimeout(() => {
      drawerSearchInputRef.current?.focus();
    }, 30);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeServerDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [drawerOpen, closeServerDrawer]);

  const handleChangeServer = () => {
    if (searchInputRef.current && searchInputRef.current.offsetParent !== null) {
      searchInputRef.current.focus();
      searchInputRef.current.select();
    } else {
      openServerDrawer(drawerOpenerRef.current);
    }
  };

  const targetSummary = isConnected
    ? vpnInfo.countryLong || vpnInfo.serverHostName || 'Connected relay'
    : selectedServer && !autoSelect
      ? `${selectedServer.countryLong || selectedServer.countryShort} · ${selectedServer.hostName}`
      : 'Automatic · Chooses a relay when you connect.';

  const isSwitchingTarget =
    isConnected &&
    selectedServer !== null &&
    !autoSelect &&
    selectedServer.hostName !== vpnInfo.serverHostName &&
    selectedServer.ip !== vpnInfo.serverIP;

  const powerActionLabel =
    vpnState === 'disconnecting'
      ? 'Disconnecting…'
      : isTransitioning
        ? 'Connecting…'
        : isConnected
          ? 'Disconnect'
          : 'Connect';

  return (
    <div className="overview-shell">
      {/* Column 1 (desktop): Docked Server Browser */}
      <div className="overview-shell__browser">
        <ServerBrowser
          searchInputRef={searchInputRef}
          countryCode={mapCountryFilter}
          onClearCountry={() => setMapCountryFilter('')}
        />
      </div>

      {/* Column 2: Central Dotted Map + Session Detail Strip */}
      <div className="overview-shell__center">
        <WorldMap
          servers={servers}
          selectedServer={selectedServer}
          activeCountryCode={vpnInfo.countryShort}
          activeHostName={vpnInfo.serverHostName}
          isConnected={isConnected}
          isConnecting={isTransitioning && !isConnected && vpnState !== 'disconnecting'}
          onSelectServer={(s) => {
            setSelectedServer(s);
            setMapCountryFilter(s.countryShort?.trim().toUpperCase() ?? '');
          }}
        />

        <SessionStrip
          isConnected={isConnected}
          connectedCountryCode={vpnInfo.countryShort}
          connectedCountryName={vpnInfo.countryLong}
          connectedHostName={vpnInfo.serverHostName}
          connectedIP={vpnInfo.serverIP}
          connectedSeconds={connectedSeconds}
          engine={engine}
          selectedServer={selectedServer}
          matchedActiveServer={matchedActiveServer}
          uploadBps={uploadBps}
          downloadBps={downloadBps}
          trafficHistory={trafficHistory}
          onChangeServer={handleChangeServer}
        />
      </div>

      {/* Column 3: Connection Panel + Ad Shield + Request Activity */}
      <aside className="overview-shell__panel" aria-label="Connection panel">
        {/* VPN Connection Section */}
        <section className="conn-panel__vpn" aria-label="VPN connection">
          <div className="conn-panel__header">
            <div className="conn-panel__title-wrap">
              <h1 className="conn-panel__headline">
                {needsAdmin ? 'Administrator access needed' : vpnHeadline(vpnState, isConnected)}
              </h1>
              <div className="conn-panel__target">
                {(isConnected ? vpnInfo.countryShort : selectedServer?.countryShort) && (
                  <OfficialFlag
                    code={isConnected ? vpnInfo.countryShort : (selectedServer?.countryShort ?? '')}
                    title={targetSummary}
                  />
                )}
                <span className="conn-panel__target-text" title={targetSummary}>
                  {targetSummary}
                </span>
                <button
                  ref={drawerOpenerRef}
                  type="button"
                  className="conn-panel__servers-btn"
                  onClick={(e) => openServerDrawer(e.currentTarget)}
                >
                  Servers
                </button>
              </div>
            </div>
            <span
              className={`conn-panel__badge ${
                isConnected ? 'is-connected' : isTransitioning ? 'is-pending' : effectiveVpnError ? 'is-error' : ''
              }`}
              title={needsAdmin ? 'Administrator access needed' : vpnHeadline(vpnState, isConnected)}
              aria-hidden="true"
            >
              <Icon icon="shield" size={16} />
            </span>
          </div>

          <div className="conn-panel__power-wrap">
            <button
              type="button"
              className={`power-button ${isConnected ? 'is-connected' : ''} ${isTransitioning ? 'is-pending' : ''}`}
              disabled={isTransitioning}
              aria-busy={isTransitioning}
              aria-label={isConnected ? 'Disconnect VPN' : 'Connect VPN'}
              title={
                isConnected
                  ? 'Disconnect the active VPN tunnel'
                  : `Connect via ${engine === 'softether' ? 'SoftEther' : 'OpenVPN'} to ${targetSummary}`
              }
              onClick={handlePowerClick}
            >
              <span className="power-button__ring" aria-hidden="true" />
              <span className="power-button__face">
                {isTransitioning ? (
                  <Spinner size={24} className="power-button__spinner" />
                ) : (
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M12 2v10" />
                    <path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
                  </svg>
                )}
                <span className="power-button__label">{powerActionLabel}</span>
              </span>
            </button>
          </div>

          <div className="conn-panel__meta">
            <div className="conn-panel__meta-row">
              <span className="conn-panel__meta-label">Protocol</span>
              <div className="vpn-protocol-switch" role="group" aria-label="VPN Protocol">
                <button
                  type="button"
                  className={`vpn-protocol-btn ${engine === 'openvpn' ? 'is-selected' : ''}`}
                  disabled={isTransitioning || isConnected}
                  title="Use OpenVPN protocol (widest compatibility)"
                  onClick={() => setEngine('openvpn')}
                >
                  OpenVPN
                </button>
                <button
                  type="button"
                  className={`vpn-protocol-btn ${engine === 'softether' ? 'is-selected' : ''}`}
                  disabled={isTransitioning || isConnected}
                  title="Use SoftEther VPN protocol (high throughput)"
                  onClick={() => setEngine('softether')}
                >
                  SoftEther
                </button>
              </div>
            </div>

            {isConnected && (
              <div className="conn-panel__meta-row">
                <span className="conn-panel__meta-label">Relay IP · Duration</span>
                <span className="conn-panel__meta-value">
                  {vpnInfo.serverIP || '—'} · <SessionTimer seconds={connectedSeconds} />
                </span>
              </div>
            )}
          </div>

          {isSwitchingTarget && (
            <div className="conn-panel__notice" role="status">
              Disconnect before switching to {selectedServer?.hostName}.
            </div>
          )}

          {effectiveVpnError && (
            <div className="conn-panel__error" role="alert">
              <Icon icon="error" size={14} />
              <div className="conn-panel__error-body">
                <span>{effectiveVpnError}</span>
                <button
                  type="button"
                  className="conn-panel__retry-btn"
                  onClick={needsAdmin ? clearVpnError : () => connectVPN().catch(() => {})}
                >
                  {needsAdmin ? 'Dismiss' : 'Retry'}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Ad Shield Section */}
        <section className="conn-panel__shield" aria-label="Ad Shield">
          <div className="conn-panel__shield-head">
            <div>
              <h2 className="conn-panel__section-title">Ad Shield</h2>
              <span
                className={`service-state ${
                  isProxyLoading ? 'is-pending' : effectiveProxyError ? 'is-error' : isProxyActive ? 'is-active' : ''
                }`}
              >
                <span className="status-dot" />
                <span>
                  {isProxyLoading
                    ? activeProxyPendingKind === 'stopping'
                      ? 'Pausing…'
                      : 'Starting…'
                    : effectiveProxyError
                      ? 'Error'
                      : isProxyActive
                        ? 'Active'
                        : 'Paused'}
                </span>
              </span>
            </div>

            <button
              type="button"
              className={`conn-panel__shield-btn ${isProxyActive ? 'is-secondary' : ''}`}
              disabled={isProxyLoading}
              aria-busy={isProxyLoading}
              onClick={() => handleProxyToggle(!isProxyActive)}
            >
              {isProxyLoading && <Spinner size={12} />}
              <span>
                {isProxyLoading
                  ? activeProxyPendingKind === 'stopping'
                    ? 'Pausing…'
                    : 'Enabling…'
                  : isProxyActive
                    ? 'Pause shield'
                    : 'Enable shield'}
              </span>
            </button>
          </div>

          {effectiveProxyError && (
            <div className="conn-panel__error" role="alert">
              <Icon icon="error" size={14} />
              <span>{effectiveProxyError}</span>
            </div>
          )}

          <div className="conn-panel__activity">
            <div className="conn-panel__activity-head">
              <span className="conn-panel__activity-title">Request Activity</span>
              <span className="conn-panel__activity-count">
                <NumberFlow value={sessionBlocks} trend={1} /> blocked
              </span>
            </div>
            <p className="conn-panel__activity-desc">
              {isProxyActive
                ? 'Live filtering active on local proxy.'
                : 'Filtered requests appear here while Ad Shield is active.'}
            </p>
            <div className="conn-panel__activity-links">
              <button type="button" className="conn-panel__link-btn" onClick={() => setActivityOpen(true)}>
                View log
              </button>
              <button type="button" className="conn-panel__link-btn" onClick={() => onNavigate('filterLists')}>
                Filter lists
              </button>
              <button type="button" className="conn-panel__link-btn" onClick={() => onNavigate('rules')}>
                Rules
              </button>
            </div>
          </div>
        </section>
      </aside>

      {/* Compact / Narrow Screen Server Browser Drawer */}
      {drawerOpen && (
        <div
          className="server-drawer-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeServerDrawer();
          }}
        >
          <div className="server-drawer" role="dialog" aria-modal="true" aria-label="Select VPN server">
            <div className="server-drawer__head">
              <h2>Select server</h2>
              <button
                type="button"
                className="server-drawer__close"
                aria-label="Close server picker"
                onClick={closeServerDrawer}
              >
                <Icon icon="cross" size={14} />
              </button>
            </div>
            <div className="server-drawer__body">
              <ServerBrowser searchInputRef={drawerSearchInputRef} onSelectServer={() => closeServerDrawer()} />
            </div>
          </div>
        </div>
      )}

      {/* Request Activity Log Dialog */}
      <Dialog
        isOpen={activityOpen}
        onClose={() => setActivityOpen(false)}
        title="Request Activity"
        className="overview-activity-dialog"
        style={{ width: 'min(760px, 92vw)' }}
      >
        <div className="overview-activity-dialog__body">
          {isProxyActive ? (
            <RequestLog />
          ) : (
            <p className="conn-panel__activity-desc">Filtered requests appear here while Ad Shield is active.</p>
          )}
        </div>
      </Dialog>
    </div>
  );
}
