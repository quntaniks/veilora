import { Button, InputGroup, ProgressBar, Icon, Collapse } from '@blueprintjs/core';
import { useState, useEffect, useCallback } from 'react';

import { AppToaster } from '@/common/toaster';
import { FluidCopyButton } from '@/components/FluidCopyButton';
import { FluidSwitch } from '@/components/FluidSwitch';
import { OfficialFlag } from '@/components/OfficialFlag';
import { SessionTimer } from '@/components/SessionTimer';
import { StatusText } from '@/components/StatusText';
import { useVPNState } from '@/context/VPNStateContext';
import {
  VPNAvailableEngines,
  VPNEngineAvailability,
  VPNProvisionSoftEther,
  VPNGetDNSResolver,
  VPNSetDNSResolver,
} from 'wails/go/app/App';
import { EventsOn } from 'wails/runtime/runtime';

import { ServerList } from './ServerList';

import './index.css';

type EngineType = 'openvpn' | 'softether';

function stateLabel(state: string): string {
  switch (state) {
    case 'connected':
      return 'Connected';
    case 'preparing':
      return 'Preparing…';
    case 'connecting':
      return 'Connecting…';
    case 'reconnecting':
      return 'Reconnecting…';
    case 'disconnecting':
      return 'Disconnecting…';
    case 'error':
      return 'Connection Error';
    default:
      return 'Disconnected';
  }
}

export function VPN() {
  const {
    vpnInfo,
    vpnState,
    engine,
    setEngine,
    isConnected,
    isTransitioning,
    connectedSeconds,
    servers,
    serversLoading,
    serversError,
    countries,
    countryFilter: country,
    setCountryFilter: setCountry,
    selectedServer,
    setSelectedServer,
    autoSelect,
    setAutoSelect,
    killSwitch,
    setKillSwitch,
    dnsProtect,
    setDnsProtect,
    favorites,
    toggleFavorite,
    vpnError,
    loadServers,
    connectVPN,
    disconnectVPN,
  } = useVPNState();

  const [availableEngines, setAvailableEngines] = useState<EngineType[]>([]);
  const [engineStatuses, setEngineStatuses] = useState<Record<EngineType, string>>({
    openvpn: 'Checking…',
    softether: 'Checking…',
  });
  const [enginesLoading, setEnginesLoading] = useState(true);

  const [dnsResolver, setDnsResolver] = useState('1.1.1.1');
  const [editingDns, setEditingDns] = useState(false);
  const [dnsDraft, setDnsDraft] = useState('');
  const [dnsSaving, setDnsSaving] = useState(false);

  const [showAdvanced, setShowAdvanced] = useState(false);

  const [autoConnectEngine, setAutoConnectEngine] = useState<'openvpn' | 'off'>(() => {
    return (localStorage.getItem('veilora_vpn_autoconnect') as 'openvpn' | 'off') || 'off';
  });

  const [installing, setInstalling] = useState(false);
  const [installProgress, setInstallProgress] = useState<{
    stage: string;
    percent: number;
    message: string;
  }>({ stage: '', percent: 0, message: '' });

  const loadEngines = useCallback(async () => {
    setEnginesLoading(true);
    try {
      let engines: EngineType[] = [];
      try {
        const availability = await VPNEngineAvailability();
        engines = (availability ?? []).filter((item) => item.ready).map((item) => item.engine as EngineType);
        setEngineStatuses((prev) => {
          const next = { ...prev };
          for (const item of availability ?? []) {
            if (item.engine === 'openvpn' || item.engine === 'softether') {
              next[item.engine] = item.ready ? 'Ready' : item.message;
            }
          }
          return next;
        });
      } catch {
        engines = await VPNAvailableEngines();
      }
      const supported = (engines ?? []).filter(
        (value): value is EngineType => value === 'openvpn' || value === 'softether',
      );
      setAvailableEngines(supported);
    } catch {
      setAvailableEngines([]);
    } finally {
      setEnginesLoading(false);
    }
  }, []);

  useEffect(() => {
    const cancel = EventsOn('vpn:engine:progress', (data: { stage: string; percent: number; message: string }) => {
      setInstallProgress(data);
      if (data.stage === 'ready') {
        setInstalling(false);
        AppToaster.show({ message: 'VPN engine installed successfully!', intent: 'success' });
        loadEngines();
      } else if (data.stage === 'error') {
        setInstalling(false);
        AppToaster.show({ message: `Install failed: ${data.message}`, intent: 'danger' });
      }
    });
    return cancel;
  }, [loadEngines]);

  useEffect(() => {
    loadEngines();
    VPNGetDNSResolver().then((val) => {
      if (val) setDnsResolver(val);
    });
  }, [loadEngines]);

  const handleConnect = async () => {
    try {
      await connectVPN();
    } catch {
      // Inline vpnError in VPNStateContext displays the failure cleanly
    }
  };

  const handleDisconnect = async () => {
    try {
      await disconnectVPN();
    } catch {
      // Inline vpnError in VPNStateContext displays the failure cleanly
    }
  };

  const handleProvisionSoftEther = async () => {
    setInstalling(true);
    setInstallProgress({ stage: 'provisioning', percent: 25, message: 'Creating SoftEther adapter…' });
    try {
      await VPNProvisionSoftEther();
      AppToaster.show({ message: 'SoftEther adapter configured successfully!', intent: 'success' });
      await loadEngines();
    } catch (err: unknown) {
      AppToaster.show({
        message: err instanceof Error ? err.message : String(err),
        intent: 'danger',
      });
    } finally {
      setInstalling(false);
    }
  };

  const isConnecting = vpnState === 'preparing' || vpnState === 'connecting' || vpnState === 'reconnecting';

  return (
    <div className="vpn-container">
      {/* 1. Primary Dedicated Connection Bar */}
      <section
        className={`vpn-bar ${
          isConnected
            ? 'is-connected'
            : isConnecting
              ? 'is-connecting'
              : vpnState === 'error'
                ? 'is-error'
                : 'is-disconnected'
        }`}
        aria-label="VPN Connection Controls"
      >
        <div className="vpn-bar__left">
          <div className="vpn-bar__indicator" />
          <div className="vpn-bar__status-text">
            <span className="vpn-bar__state">
              <StatusText>{stateLabel(vpnState)}</StatusText>
            </span>
            <span className="vpn-bar__target">
              {isConnected ? (
                <>
                  <OfficialFlag code={vpnInfo.countryShort} title={vpnInfo.countryLong} />
                  <span>{vpnInfo.countryLong || vpnInfo.serverHostName}</span>
                  {vpnInfo.serverIP && (
                    <>
                      <span>·</span>
                      <span className="vpn-bar__ip">{vpnInfo.serverIP}</span>
                      <FluidCopyButton value={vpnInfo.serverIP} label="Copy relay IP" />
                    </>
                  )}
                  <span>·</span>
                  <span className="vpn-bar__timer">
                    <SessionTimer seconds={connectedSeconds} />
                  </span>
                </>
              ) : selectedServer && !autoSelect ? (
                <>
                  <OfficialFlag code={selectedServer.countryShort} title={selectedServer.countryLong} />
                  <span>Target: {selectedServer.hostName}</span>
                </>
              ) : (
                'Target: Automatic (Recommended relay)'
              )}
            </span>
          </div>
        </div>

        <div className="vpn-bar__right">
          {/* Fluid Functionalism Segmented Protocol Switcher */}
          <div className="vpn-protocol-switch" role="group" aria-label="VPN Protocol">
            <button
              type="button"
              className={`vpn-protocol-btn ${engine === 'openvpn' ? 'is-selected' : ''}`}
              disabled={isTransitioning || isConnected}
              onClick={() => setEngine('openvpn')}
            >
              OpenVPN
            </button>
            <button
              type="button"
              className={`vpn-protocol-btn ${engine === 'softether' ? 'is-selected' : ''}`}
              disabled={isTransitioning || isConnected}
              onClick={() => setEngine('softether')}
            >
              SoftEther
            </button>
          </div>

          {/* Primary Action Button */}
          <Button
            intent={isConnected ? 'danger' : 'primary'}
            loading={isTransitioning && !isConnecting}
            disabled={
              (vpnInfo.killSwitchOn && !isConnected) ||
              (isTransitioning && !isConnecting) ||
              (!isConnected && !availableEngines.includes(engine))
            }
            className="vpn-bar__primary-btn"
            onClick={isConnected ? handleDisconnect : handleConnect}
          >
            <StatusText>{isConnected ? 'Disconnect' : isConnecting ? 'Connecting…' : 'Connect'}</StatusText>
          </Button>

          {isConnecting && (
            <Button intent="danger" variant="outlined" icon="cross" onClick={handleDisconnect} title="Cancel">
              Cancel
            </Button>
          )}

          {vpnInfo.killSwitchOn && !isConnected && (
            <Button intent="warning" onClick={handleDisconnect}>
              Release kill switch
            </Button>
          )}
          {vpnState === 'error' && !vpnInfo.killSwitchOn && availableEngines.includes(engine) && (
            <Button intent="primary" variant="outlined" icon="refresh" onClick={handleConnect}>
              Retry
            </Button>
          )}
        </div>
      </section>

      {/* 2. SoftEther Provisioning Alert (only shown when SoftEther needs setup) */}
      {engine === 'softether' && !availableEngines.includes('softether') && !enginesLoading && (
        <section className="vpn-provision-box" aria-label="Engine Setup Notice">
          <div className="vpn-provision-box__info">
            <strong>SoftEther Virtual Adapter Required</strong>
            <span>{engineStatuses.softether || 'Configure native Neo6 adapter for SoftEther connections.'}</span>
            {installing && (
              <ProgressBar
                intent="primary"
                value={installProgress.percent / 100}
                animate
                style={{ marginTop: '6px' }}
              />
            )}
          </div>
          <Button intent="primary" icon="wrench" loading={installing} onClick={handleProvisionSoftEther}>
            Provision Adapter
          </Button>
        </section>
      )}

      {/* 3. Server Browser & Table */}
      {vpnError && !isConnected && !isTransitioning && (
        <div className="conn-panel__error" role="alert">
          <Icon icon="error" size={14} />
          <span>{vpnError}</span>
        </div>
      )}
      {serversError && servers.length > 0 && <p role="alert">Refresh failed. Showing the previous server list.</p>}
      <ServerList
        servers={servers}
        loading={serversLoading}
        loadError={Boolean(serversError) && servers.length === 0}
        onRefresh={() => loadServers(true)}
        selectedHost={autoSelect ? '' : (selectedServer?.hostName ?? '')}
        activeHost={isConnected ? vpnInfo.serverHostName : ''}
        favorites={favorites}
        onToggleFavorite={toggleFavorite}
        onSelect={(s) => {
          setAutoSelect(false);
          setSelectedServer(s);
        }}
        disabled={isTransitioning}
        countryFilter={country}
        onCountryFilterChange={(c) => {
          setCountry(c);
          setSelectedServer(null);
          setAutoSelect(true);
        }}
        countries={countries}
      />

      {/* 4. Collapsible Advanced VPN Settings */}
      <section className="vpn-advanced" aria-label="Advanced Settings">
        <button
          type="button"
          className="vpn-advanced__toggle"
          onClick={() => setShowAdvanced(!showAdvanced)}
          aria-expanded={showAdvanced}
        >
          <span>Advanced VPN Configuration</span>
          <Icon icon={showAdvanced ? 'chevron-up' : 'chevron-down'} size={14} />
        </button>

        <Collapse isOpen={showAdvanced}>
          <div className="vpn-advanced__content">
            <div className="vpn-advanced__row">
              <div>
                <label htmlFor="vpn-autoselect-switch">Auto-select recommended relay</label>
                <div>
                  <span>Connects to highest scoring node if no server is selected</span>
                </div>
              </div>
              <FluidSwitch
                id="vpn-autoselect-switch"
                checked={autoSelect}
                disabled={isTransitioning || isConnected}
                onChange={(checked) => {
                  setAutoSelect(checked);
                  if (checked) setSelectedServer(null);
                }}
              />
            </div>

            <div className="vpn-advanced__row">
              <div>
                <label htmlFor="vpn-autoconnect-switch">Auto-connect on launch</label>
                <div>
                  <span>Connect to the best available OpenVPN relay when Veilora starts</span>
                </div>
              </div>
              <FluidSwitch
                id="vpn-autoconnect-switch"
                checked={autoConnectEngine === 'openvpn'}
                onChange={(checked) => {
                  const val = checked ? 'openvpn' : 'off';
                  setAutoConnectEngine(val);
                  localStorage.setItem('veilora_vpn_autoconnect', val);
                }}
              />
            </div>

            {engine === 'openvpn' && /Windows/i.test(navigator.userAgent) && (
              <div className="vpn-advanced__row">
                <div>
                  <label htmlFor="vpn-guard">Kill switch (experimental)</label>
                  <div>
                    <span>
                      After OpenVPN connects, block outside traffic if the tunnel drops. Disconnect or quit to release.
                      Requires bundled Windows OpenVPN. Also applies to tray connections.
                    </span>
                  </div>
                </div>
                <FluidSwitch
                  id="vpn-guard"
                  checked={killSwitch}
                  disabled={isTransitioning || isConnected || vpnInfo.killSwitchOn}
                  onChange={setKillSwitch}
                />
              </div>
            )}

            <div className="vpn-advanced__row">
              <div>
                <label htmlFor="vpn-dns-protect-switch">DNS Leak Protection</label>
                <div>
                  <span>Enforce local resolver overrides to prevent DNS leaks</span>
                </div>
              </div>
              <FluidSwitch
                id="vpn-dns-protect-switch"
                checked={dnsProtect}
                disabled={isTransitioning || isConnected}
                onChange={(checked) => setDnsProtect(checked)}
              />
            </div>

            <div className="vpn-advanced__row">
              <div>
                <label htmlFor="vpn-dns-input">Custom DNS Resolver</label>
                <div>
                  <span>Upstream server queried during VPN routing</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <InputGroup
                  id="vpn-dns-input"
                  value={editingDns ? dnsDraft : dnsResolver}
                  disabled={isTransitioning || isConnected || (!editingDns && dnsSaving)}
                  onChange={(e) => setDnsDraft(e.target.value)}
                  onFocus={() => {
                    if (!editingDns) {
                      setDnsDraft(dnsResolver);
                      setEditingDns(true);
                    }
                  }}
                  style={{ width: '130px' }}
                />
                {editingDns && (
                  <Button
                    intent="primary"
                    loading={dnsSaving}
                    onClick={async () => {
                      setDnsSaving(true);
                      try {
                        await VPNSetDNSResolver(dnsDraft.trim());
                        setDnsResolver(dnsDraft.trim());
                        setEditingDns(false);
                      } catch (err: unknown) {
                        AppToaster.show({
                          message: err instanceof Error ? err.message : String(err),
                          intent: 'danger',
                        });
                      } finally {
                        setDnsSaving(false);
                      }
                    }}
                  >
                    Save
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Collapse>
      </section>
    </div>
  );
}
