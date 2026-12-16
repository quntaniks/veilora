import { createContext, useContext, ReactNode, useState, useEffect, useCallback, useMemo, useRef } from 'react';

import {
  VPNConnectBest,
  VPNConnectToServer,
  VPNDisconnect,
  VPNGetServers,
  VPNGetStatus,
  VPNRefreshServers,
} from 'wails/go/app/App';
import { GetOpenVPNGuard, SetOpenVPNGuard } from 'wails/go/config/Config';
import { vpn } from 'wails/go/models';
import { EventsOn } from 'wails/runtime/runtime';

export type VPNState =
  | 'disconnected'
  | 'preparing'
  | 'connecting'
  | 'reconnecting'
  | 'connected'
  | 'disconnecting'
  | 'error';

export type PendingVPNAction = 'connecting' | 'disconnecting' | null;
export type VPNEngine = 'openvpn' | 'softether';

export interface VPNStatus {
  state: VPNState;
  message: string;
}

export interface VPNConnectionInfo {
  serverHostName: string;
  serverIP: string;
  countryLong: string;
  countryShort: string;
  engine: string;
  status: VPNStatus;
  killSwitchOn: boolean;
  dnsProtectionOn: boolean;
}

export interface VPNServer {
  hostName: string;
  ip: string;
  score: number;
  ping: number;
  speed: number;
  countryLong: string;
  countryShort: string;
  numVpnSessions: number;
  uptime: number;
  totalUsers: number;
  totalTraffic: number;
  logType: string;
  operator: string;
  message: string;
  computedScore: number;
  openVpnConfigBase64: string;
}

const FAVORITES_STORAGE_KEY = 'veilora_vpn_favorites';

const defaultInfo: VPNConnectionInfo = {
  serverHostName: '',
  serverIP: '',
  countryLong: '',
  countryShort: '',
  engine: 'openvpn',
  status: { state: 'disconnected', message: '' },
  killSwitchOn: false,
  dnsProtectionOn: false,
};

export interface TrafficPoint {
  uploadBps: number;
  downloadBps: number;
}

const TRAFFIC_HISTORY_LIMIT = 30;

interface VPNStateContextType {
  vpnInfo: VPNConnectionInfo;
  vpnState: VPNState;
  engine: VPNEngine;
  setEngine: (engine: VPNEngine) => void;
  isConnected: boolean;
  isTransitioning: boolean;
  pendingAction: PendingVPNAction;
  setPendingAction: (action: PendingVPNAction) => void;
  connectedSeconds: number;
  uploadBps: number;
  downloadBps: number;
  trafficHistory: TrafficPoint[];
  refreshStatus: () => void;

  // Shared server browser & selection state
  servers: VPNServer[];
  serversLoading: boolean;
  serversError: string | null;
  countries: string[];
  countryFilter: string;
  setCountryFilter: (country: string) => void;
  selectedServer: VPNServer | null;
  setSelectedServer: (server: VPNServer | null) => void;
  autoSelect: boolean;
  setAutoSelect: (auto: boolean) => void;
  killSwitch: boolean;
  setKillSwitch: (enabled: boolean) => void;
  dnsProtect: boolean;
  setDnsProtect: (protect: boolean) => void;
  favorites: string[];
  toggleFavorite: (hostName: string) => void;
  isFavorite: (hostName: string) => boolean;
  vpnError: string | null;
  clearVpnError: () => void;
  loadServers: (countryOverride?: string, refresh?: boolean) => Promise<void>;
  connectVPN: (serverOverride?: VPNServer | null) => Promise<void>;
  disconnectVPN: () => Promise<void>;
}

const VPNStateContext = createContext<VPNStateContextType | undefined>(undefined);

function normalizeInfo(info: vpn.ConnectionInfo): VPNConnectionInfo {
  const state = info.status?.state;
  const knownState: VPNState =
    state === 'connected' ||
    state === 'preparing' ||
    state === 'connecting' ||
    state === 'reconnecting' ||
    state === 'disconnecting' ||
    state === 'disconnected' ||
    state === 'error'
      ? state
      : 'error';
  return { ...info, status: { state: knownState, message: info.status?.message ?? '' } };
}

function loadSavedFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function VPNStateProvider({ children }: { children: ReactNode }) {
  const [vpnInfo, setVpnInfo] = useState<VPNConnectionInfo>(defaultInfo);
  const [engine, setEngine] = useState<VPNEngine>('openvpn');
  const [pendingAction, setPendingAction] = useState<PendingVPNAction>(null);
  const [connectedSeconds, setConnectedSeconds] = useState(0);
  const [traffic, setTraffic] = useState<TrafficPoint>({ uploadBps: 0, downloadBps: 0 });
  const [trafficHistory, setTrafficHistory] = useState<TrafficPoint[]>([]);
  const connectedSinceRef = useRef<number | null>(null);

  const [servers, setServers] = useState<VPNServer[]>([]);
  const [serversLoading, setServersLoading] = useState(false);
  const [serversError, setServersError] = useState<string | null>(null);
  const [countries, setCountries] = useState<string[]>([]);
  const [countryFilter, setCountryFilter] = useState('');
  const [selectedServer, setSelectedServerState] = useState<VPNServer | null>(null);
  const [autoSelect, setAutoSelect] = useState(true);
  const [killSwitch, setGuard] = useState(false);
  const [guardReady, setGuardReady] = useState(false);
  const setKillSwitch = useCallback(async (value: boolean) => {
    setGuardReady(false);
    try {
      await SetOpenVPNGuard(value);
      setGuard(value);
    } catch {
      setVpnError('Could not save the OpenVPN kill switch setting.');
    } finally {
      setGuardReady(true);
    }
  }, []);
  const [dnsProtect, setDnsProtect] = useState(true);
  const [favorites, setFavorites] = useState<string[]>(loadSavedFavorites);
  const [vpnError, setVpnError] = useState<string | null>(null);
  const serverRequestId = useRef(0);

  const setSelectedServer = useCallback((server: VPNServer | null) => {
    setSelectedServerState(server);
    if (server) {
      setAutoSelect(false);
    }
  }, []);

  const toggleFavorite = useCallback((hostName: string) => {
    setFavorites((prev) => {
      const next = prev.includes(hostName) ? prev.filter((id) => id !== hostName) : [...prev, hostName];
      try {
        window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const isFavorite = useCallback((hostName: string) => favorites.includes(hostName), [favorites]);

  const clearVpnError = useCallback(() => {
    setVpnError(null);
  }, []);

  const refreshStatus = useCallback(() => {
    VPNGetStatus()
      .then((info) => {
        if (info) setVpnInfo(normalizeInfo(info));
      })
      .catch(() => {});
  }, []);

  const loadServers = useCallback(async (countryOverride?: string, refresh = false) => {
    const reqId = ++serverRequestId.current;
    const targetCountry = countryOverride !== undefined ? countryOverride : '';
    setServersLoading(true);
    setServersError(null);
    try {
      if (refresh) {
        await VPNRefreshServers();
      }
      const list = await VPNGetServers(targetCountry, false);
      if (reqId === serverRequestId.current) {
        const relays = list ?? [];
        setServers(relays);
        if (!targetCountry)
          setCountries([...new Set(relays.map((relay) => relay.countryShort).filter(Boolean))].sort());
      }
    } catch (err: unknown) {
      if (reqId === serverRequestId.current) {
        const msg = err instanceof Error ? err.message : String(err);
        setServersError(msg || 'Failed to load servers.');
      }
    } finally {
      if (reqId === serverRequestId.current) {
        setServersLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    refreshStatus();
    loadServers('');
    const cancel = EventsOn('vpn:statusChanged', (info: vpn.ConnectionInfo) => {
      if (info) {
        const normalized = normalizeInfo(info);
        setVpnInfo(normalized);
        setPendingAction(null);
        if (normalized.status.state === 'error') {
          setVpnError(normalized.status.message || 'VPN connection failed.');
          setTraffic({ uploadBps: 0, downloadBps: 0 });
          setTrafficHistory([]);
        } else if (normalized.status.state === 'disconnected') {
          setTraffic({ uploadBps: 0, downloadBps: 0 });
          setTrafficHistory([]);
        } else if (normalized.status.state === 'connected' || normalized.status.state === 'connecting') {
          setVpnError(null);
        }
      }
    });
    const cancelTraffic = EventsOn('vpn:traffic', (sample: TrafficPoint) => {
      if (!sample) return;
      const point: TrafficPoint = {
        uploadBps: Number(sample.uploadBps) || 0,
        downloadBps: Number(sample.downloadBps) || 0,
      };
      setTraffic(point);
      setTrafficHistory((prev) => [...prev.slice(-(TRAFFIC_HISTORY_LIMIT - 1)), point]);
    });
    const cancelPings = EventsOn('vpn:pings', (pings: Record<string, number>) => {
      if (!pings || typeof pings !== 'object') return;
      setServers((prev) =>
        prev.map((srv) => {
          const measured = pings[srv.hostName];
          return typeof measured === 'number' && measured > 0 ? { ...srv, ping: measured } : srv;
        }),
      );
      setSelectedServerState((prev) => {
        if (!prev) return prev;
        const measured = pings[prev.hostName];
        return typeof measured === 'number' && measured > 0 ? { ...prev, ping: measured } : prev;
      });
    });
    return () => {
      cancel();
      cancelTraffic();
      cancelPings();
    };
  }, [refreshStatus, loadServers]);

  const rawVpnState = vpnInfo.status?.state ?? 'disconnected';
  const vpnState: VPNState =
    pendingAction && (rawVpnState === 'disconnected' || rawVpnState === 'connected' || rawVpnState === 'error')
      ? pendingAction
      : rawVpnState;
  const isConnected = rawVpnState === 'connected' && pendingAction !== 'disconnecting';
  const isTransitioning =
    !guardReady ||
    pendingAction !== null ||
    rawVpnState === 'preparing' ||
    rawVpnState === 'connecting' ||
    rawVpnState === 'reconnecting' ||
    rawVpnState === 'disconnecting';

  const connectVPN = useCallback(
    async (serverOverride?: VPNServer | null) => {
      if (isTransitioning) return;
      setVpnError(null);
      setPendingAction('connecting');
      const target = serverOverride !== undefined ? serverOverride : autoSelect ? null : selectedServer;
      try {
        if (!target) {
          await VPNConnectBest(countryFilter, engine, engine === 'openvpn' && killSwitch, dnsProtect);
        } else {
          await VPNConnectToServer(target.hostName, engine, engine === 'openvpn' && killSwitch, dnsProtect);
        }
      } catch (err: unknown) {
        setPendingAction(null);
        const msg = err instanceof Error ? err.message : String(err);
        setVpnError(msg || 'VPN connection failed.');
        throw err;
      }
    },
    [isTransitioning, autoSelect, selectedServer, countryFilter, engine, killSwitch, dnsProtect],
  );

  useEffect(() => {
    let active = true;
    void GetOpenVPNGuard()
      .then((enabled) => {
        if (active) {
          setGuard(enabled);
          setGuardReady(true);
        }
      })
      .catch(() => {
        if (active) setVpnError('Unable to read VPN protection settings. Restart Veilora.');
      });
    return () => {
      active = false;
    };
  }, []);

  const startupChecked = useRef(false);
  useEffect(() => {
    if (!guardReady || startupChecked.current) return;
    startupChecked.current = true;
    if (localStorage.getItem('veilora_vpn_autoconnect') !== 'openvpn') return;
    void VPNGetStatus()
      .then(async (info) => {
        if (info?.status?.state !== 'disconnected' || info.killSwitchOn) return;
        setPendingAction('connecting');
        await VPNConnectBest('', 'openvpn', killSwitch, dnsProtect);
      })
      .catch((error: unknown) => {
        setPendingAction(null);
        setVpnError(error instanceof Error ? error.message : String(error));
      });
  }, [guardReady, killSwitch, dnsProtect]);

  const disconnectVPN = useCallback(async () => {
    if (pendingAction === 'disconnecting' || rawVpnState === 'disconnecting') return;
    setVpnError(null);
    setPendingAction('disconnecting');
    try {
      await VPNDisconnect();
    } catch (err: unknown) {
      setPendingAction(null);
      const msg = err instanceof Error ? err.message : String(err);
      setVpnError(msg || 'VPN disconnect failed.');
      throw err;
    }
  }, [pendingAction, rawVpnState]);

  useEffect(() => {
    if (rawVpnState !== 'connected') {
      connectedSinceRef.current = null;
      return;
    }

    if (connectedSinceRef.current === null) {
      connectedSinceRef.current = Date.now();
    }

    const timer = window.setInterval(() => {
      if (connectedSinceRef.current !== null) {
        setConnectedSeconds(Math.floor((Date.now() - connectedSinceRef.current) / 1000));
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [rawVpnState]);

  const value = useMemo(
    () => ({
      vpnInfo,
      vpnState,
      engine,
      setEngine,
      isConnected,
      isTransitioning,
      pendingAction,
      setPendingAction,
      connectedSeconds: isConnected ? connectedSeconds : 0,
      uploadBps: isConnected ? traffic.uploadBps : 0,
      downloadBps: isConnected ? traffic.downloadBps : 0,
      trafficHistory: isConnected ? trafficHistory : [],
      refreshStatus,
      servers,
      serversLoading,
      serversError,
      countries,
      countryFilter,
      setCountryFilter,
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
      isFavorite,
      vpnError,
      clearVpnError,
      loadServers,
      connectVPN,
      disconnectVPN,
    }),
    [
      vpnInfo,
      vpnState,
      engine,
      isConnected,
      isTransitioning,
      pendingAction,
      connectedSeconds,
      traffic,
      trafficHistory,
      refreshStatus,
      servers,
      serversLoading,
      serversError,
      countries,
      countryFilter,
      selectedServer,
      setSelectedServer,
      autoSelect,
      killSwitch,
      setKillSwitch,
      dnsProtect,
      favorites,
      toggleFavorite,
      isFavorite,
      vpnError,
      clearVpnError,
      loadServers,
      connectVPN,
      disconnectVPN,
    ],
  );

  return <VPNStateContext.Provider value={value}>{children}</VPNStateContext.Provider>;
}

export function useVPNState() {
  const context = useContext(VPNStateContext);
  if (!context) {
    return {
      vpnInfo: defaultInfo,
      vpnState: 'disconnected' as VPNState,
      engine: 'openvpn' as VPNEngine,
      setEngine: () => {},
      isConnected: false,
      isTransitioning: false,
      pendingAction: null as PendingVPNAction,
      setPendingAction: () => {},
      connectedSeconds: 0,
      uploadBps: 0,
      downloadBps: 0,
      trafficHistory: [] as TrafficPoint[],
      refreshStatus: () => {},
      servers: [] as VPNServer[],
      serversLoading: false,
      serversError: null as string | null,
      countries: [] as string[],
      countryFilter: '',
      setCountryFilter: () => {},
      selectedServer: null as VPNServer | null,
      setSelectedServer: () => {},
      autoSelect: true,
      setAutoSelect: () => {},
      killSwitch: false,
      setKillSwitch: () => {},
      dnsProtect: true,
      setDnsProtect: () => {},
      favorites: [] as string[],
      toggleFavorite: () => {},
      isFavorite: () => false,
      vpnError: null as string | null,
      clearVpnError: () => {},
      loadServers: async () => {},
      connectVPN: async () => {},
      disconnectVPN: async () => {},
    };
  }
  return context;
}
