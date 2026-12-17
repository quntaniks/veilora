import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Alert, Linking, Platform } from "react-native";

import {
  connectVpn,
  disconnectVpn,
  getVpnState,
  isNativeVpnSupported,
  measurePings,
  NativeTunnelStatus,
  NativeVpnState,
  prepareVpn,
  subscribeVpnState,
} from "@/modules/veilora-vpn";

import { loadPreferredDirectory, restoreIndependently } from "@/services/relayDirectory";
import { refreshSelection, waitForState } from "@/services/tunnelTransition";

export type VPNStatus = NativeTunnelStatus;
export type VPNProtocol = "auto" | "openvpn-udp" | "openvpn-tcp";

export interface VPNServer {
  id: string;
  hostName: string;
  ip: string;
  countryLong: string;
  countryShort: string;
  ping: number;
  speedMbps: number;
  sessions: number;
  operator: string;
  score: number;
  ovpnConfigBase64?: string;
  custom?: boolean;
}

export interface ActiveTunnelServer {
  id: string | null;
  name: string | null;
  countryLong: string | null;
  countryShort: string | null;
}

export interface CountryGroup {
  countryCode: string;
  countryName: string;
  serverCount: number;
  bestServer: VPNServer;
  minPing: number;
}

export interface VPNSettings {
  protocol: VPNProtocol;
  customDns: boolean;
  dnsServer: string;
}

export interface TunnelTelemetry {
  localIp: string | null;
  dnsServers: string[];
  bytesIn: number;
  bytesOut: number;
  connectedAt: number | null;
}

export interface ConnectionRecovery {
  label: string;
  action: () => Promise<void> | void;
}

interface VPNContextValue {
  status: VPNStatus;
  stage: string;
  readableStage: string;
  connectionError: string | null;
  recoveryAction: ConnectionRecovery | null;
  tunnelInfo: TunnelTelemetry;
  nativeSupported: boolean;
  exporting: boolean;
  selectedServer: VPNServer | null;
  activeServer: ActiveTunnelServer | null;
  servers: VPNServer[];
  availableCountries: CountryGroup[];
  loadingServers: boolean;
  serverRefreshError: string | null;
  serverSearchQuery: string;
  setServerSearchQuery: (query: string) => void;
  settings: VPNSettings;
  connect: (server?: VPNServer) => Promise<void>;
  disconnect: () => Promise<boolean>;
  switchServer: (server: VPNServer) => Promise<void>;
  exportProfile: () => Promise<void>;
  selectServer: (server: VPNServer) => void;
  removeCustomServer: (id: string) => Promise<void>;
  addCustomServer: (server: VPNServer) => Promise<void>;
  selectCountry: (countryCode: string) => void;
  refreshServers: () => Promise<void>;
  probeCountryServers: (countryKey: string) => Promise<void>;
  updateSettings: (patch: Partial<VPNSettings>) => void;
  openVPNSettings: () => Promise<void>;
  dismissError: () => void;
}

const DEFAULT_SETTINGS: VPNSettings = {
  protocol: "auto",
  customDns: false,
  dnsServer: "1.1.1.1",
};

const EMPTY_TUNNEL_INFO: TunnelTelemetry = {
  localIp: null,
  dnsServers: [],
  bytesIn: 0,
  bytesOut: 0,
  connectedAt: null,
};

const STORAGE_KEYS = {
  settings: "@vpn/settings",
  selectedServer: "@vpn/selected_server",
  cachedServers: "@vpn/cached_servers",
  customServers: "@vpn/custom_servers",
};

const VPNContext = createContext<VPNContextValue | null>(null);

function normalizeSettings(raw: Partial<VPNSettings> | null): VPNSettings {
  const proto = raw?.protocol;
  const validProto: VPNProtocol =
    proto === "auto" || proto === "openvpn-udp" || proto === "openvpn-tcp"
      ? proto
      : "auto";
  return {
    protocol: validProto,
    customDns: Boolean(raw?.customDns),
    dnsServer:
      typeof raw?.dnsServer === "string" && raw.dnsServer.trim()
        ? raw.dnsServer.trim()
        : "1.1.1.1",
  };
}

export function formatReadableStage(stage: string): string {
  if (!stage || stage === "idle") return "";
  const upper = stage.toUpperCase();
  if (upper.includes("RESOLVE")) return "Resolving server address...";
  if (upper.includes("TCP_CONNECT") || upper.includes("WAIT")) return "Connecting to server...";
  if (upper.includes("AUTH")) return "Verifying credentials...";
  if (upper.includes("GET_CONFIG")) return "Downloading tunnel configuration...";
  if (upper.includes("ASSIGN_IP")) return "Configuring network routing...";
  if (upper.includes("CONNECTED")) return "Secure tunnel established";
  if (upper.includes("RECONNECTING")) return "Reconnecting tunnel...";
  if (upper.includes("EXITING")) return "Disconnecting tunnel...";
  return stage.charAt(0).toUpperCase() + stage.slice(1);
}

const unavailableCountry = "Your selected country is unavailable. Choose another location.";
const VPN_GATE_URL = "https://www.vpngate.net/api/iphone/";
const VPN_GATE_MIRROR = "https://raw.githubusercontent.com/GeorgeXie2333/vpngate-list-mirror";

const directoryURL = process.env.EXPO_PUBLIC_RELAY_DIRECTORY_URL ??
  "https://veilora-relays.relay-directory.workers.dev/v1/servers.csv";

async function fetchDirectoryFile(url: string, timeoutMs = 20000): Promise<string> {
  if (!url.startsWith("https://")) throw new Error("HTTPS directory required");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (response.url && !response.url.startsWith("https://")) throw new Error("Insecure directory redirect");
    if (!response.ok) throw new Error(`Directory returned HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchMirrorDirectory(): Promise<string> {
  const index = JSON.parse(await fetchDirectoryFile(`${VPN_GATE_MIRROR}/main/latest.json`));
  const age = Date.now() - Date.parse(index.fetched_at);
  if (index.schema_version !== 1 || !/^[a-f0-9]{40}$/.test(index.data_commit) ||
      !Number.isFinite(age) || age < -300_000 || age > 24 * 60 * 60 * 1000) {
    throw new Error("VPN Gate mirror index is unsupported or stale");
  }
  return fetchDirectoryFile(`${VPN_GATE_MIRROR}/${index.data_commit}/data/vpngate.csv`);
}

function extractRemotePort(ovpnConfigBase64?: string): number {
  if (!ovpnConfigBase64 || typeof globalThis.atob !== "function") return 443;
  try {
    const decoded = globalThis.atob(ovpnConfigBase64);
    const match = /^\s*remote\s+\S+\s+(\d+)/im.exec(decoded);
    const port = match ? parseInt(match[1], 10) : 443;
    return Number.isFinite(port) && port >= 1 && port <= 65535 ? port : 443;
  } catch {
    return 443;
  }
}

export function VPNProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<VPNStatus>("disconnected");
  const statusRef = useRef<VPNStatus>("disconnected");
  statusRef.current = status;
  const selectedServerRef = useRef<VPNServer | null>(null);
  const [stage, setStage] = useState<string>("idle");
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [recoveryAction, setRecoveryAction] = useState<ConnectionRecovery | null>(null);
  const [tunnelInfo, setTunnelInfo] = useState<TunnelTelemetry>(EMPTY_TUNNEL_INFO);
  const [activeServer, setActiveServer] = useState<ActiveTunnelServer | null>(null);

  const [exporting, setExporting] = useState(false);
  const exportInProgress = useRef(false);
  const [selectedServer, setSelectedServer] = useState<VPNServer | null>(null);
  const refreshId = useRef(0);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [providerServers, setServers] = useState<VPNServer[]>([]);
  const [customServers, setCustomServers] = useState<VPNServer[]>([]);
  const servers = useMemo(() => [...customServers, ...providerServers], [customServers, providerServers]);
  const [loadingServers, setLoadingServers] = useState(false);
  const [serverRefreshError, setServerRefreshError] = useState<string | null>(null);
  const [serverSearchQuery, setServerSearchQuery] = useState("");
  const [settings, setSettings] = useState<VPNSettings>(DEFAULT_SETTINGS);

  const applyNativeState = useCallback((nativeState: NativeVpnState) => {
    setStatus(nativeState.status);
    setStage(nativeState.stage || "idle");

    if (nativeState.status === "connected") {
      setConnectionError(null);
      setRecoveryAction(null);
      setActiveServer({
        id: nativeState.serverId ?? null,
        name: nativeState.serverName ?? null,
        countryLong: nativeState.countryLong ?? null,
        countryShort: nativeState.countryShort ?? null,
      });
    } else if (nativeState.status === "disconnected") {
      setActiveServer(null);
      if (nativeState.error) {
        setConnectionError(nativeState.error);
      }
    }

    setTunnelInfo({
      localIp: nativeState.localIp ?? null,
      dnsServers: Array.isArray(nativeState.dnsServers) ? nativeState.dnsServers : [],
      bytesIn: nativeState.bytesIn ?? 0,
      bytesOut: nativeState.bytesOut ?? 0,
      connectedAt: nativeState.connectedAt ?? null,
    });
  }, []);

  useEffect(() => {
    let active = true;
    let receivedEvent = false;
    const unsubscribe = subscribeVpnState(state => {
      receivedEvent = true;
      applyNativeState(state);
    });
    async function restore(key: keyof typeof STORAGE_KEYS) {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS[key]);
      if (!raw || !active) return;
      const data = JSON.parse(raw);
      if (key === "settings") {
        if (!data || typeof data !== "object" || Array.isArray(data)) throw Error("Invalid settings");
        setSettings(normalizeSettings(data));
        return;
      }
      const list = key === "selectedServer" ? [data] : data;
      if (!Array.isArray(list) || list.some(s => !s || !s.id ||
          ["id","hostName","ip","operator","countryLong","countryShort","ovpnConfigBase64"]
            .some(field => typeof s[field] !== "string"))) throw Error("Invalid server data");
      if (key === "selectedServer") {
        const saved = { ...data, ping: 0 };
        selectedServerRef.current = saved;
        setSelectedServer(saved);
      } else if (key === "cachedServers") {
        setServers(list.map(s => ({ ...s, ping: 0 })));
      } else setCustomServers(list);
    }
    void restoreIndependently({
      settings: () => restore("settings"),
      selection: () => restore("selectedServer"),
      cache: () => restore("cachedServers"),
      profiles: () => restore("customServers"),
      tunnel: async () => {
        const state = await getVpnState();
        if (active && state && !receivedEvent) applyNativeState(state);
      },
    }).then(failed => {
      if (!active) return;
      if (failed.length) setRestoreError("Could not restore: " + failed.join(", "));
      void refreshServers();
    });
    return () => {
      active = false;
      refreshId.current++;
      unsubscribe();
    };
  }, [applyNativeState]);

  const probeTargets = useCallback(async (targets: VPNServer[]) => {
    if (!isNativeVpnSupported || targets.length === 0 || statusRef.current !== "disconnected") {
      return;
    }
    const rtts = await measurePings(
      targets.map((s) => ({
        id: s.id,
        ip: s.ip,
        port: extractRemotePort(s.ovpnConfigBase64),
      })),
      1200
    );
    if (Object.keys(rtts).length === 0) return;

    setServers((prev) =>
      prev.map((s) => (rtts[s.id] !== undefined ? { ...s, ping: rtts[s.id] } : s))
    );
    setSelectedServer(prev => prev && rtts[prev.id] !== undefined
      ? { ...prev, ping: rtts[prev.id] } : prev);
  }, []);

  const probeCountryServers = useCallback(
    async (countryKey: string) => {
      if (countryKey === "__CUSTOM__") return;
      const unprobed = providerServers.filter(
        (s) => (s.countryShort || s.countryLong || "OTHER").toUpperCase() === countryKey && s.ping === 0
      );
      await probeTargets(unprobed.slice(0, 3));
    },
    [providerServers, probeTargets]
  );

  const refreshServers = useCallback(async () => {
    const id = ++refreshId.current;
    setLoadingServers(true);
    setServerRefreshError(null);
    let parsed: VPNServer[] = [];
    try {
      await loadPreferredDirectory(
        directoryURL ? () => fetchDirectoryFile(directoryURL) : undefined,
        () => [fetchDirectoryFile(VPN_GATE_URL), fetchMirrorDirectory()],
        rows => {
          if (id !== refreshId.current) return;
          parsed = rows;
          setServers(rows);
          const preferred = selectedServerRef.current;
          const exact = preferred && rows.find(s => s.id === preferred.id && s.countryShort === preferred.countryShort);
          if (!preferred?.custom) {
            const initial = exact ?? (preferred ? null : rows[0]);
            if (!preferred) selectedServerRef.current = initial;
            setSelectedServer(initial);
          }
        },
      );
      if (id !== refreshId.current) return;
      if (!parsed.length) throw new Error("No usable profiles");
      const currentSelected = refreshSelection(selectedServerRef.current, parsed);
      setSelectedServer(currentSelected);
      if (currentSelected) {
        selectedServerRef.current = currentSelected;
        void AsyncStorage.setItem(STORAGE_KEYS.selectedServer, JSON.stringify(currentSelected)).catch(() => {});
      } else {
        setServerRefreshError(unavailableCountry);
      }
      // Limit startup checks to three relays, including the selection.
      const topPerCountry: VPNServer[] = [];
      const seenCountries = new Set<string>();
      const seenIds = new Set<string>();
      if (currentSelected && !currentSelected.custom) {
        topPerCountry.push(currentSelected);
        seenIds.add(currentSelected.id);
      }
      for (const srv of parsed) {
        if (topPerCountry.length >= 3) break;
        if (!seenCountries.has(srv.countryShort)) {
          seenCountries.add(srv.countryShort);
          if (!seenIds.has(srv.id)) {
            seenIds.add(srv.id);
            topPerCountry.push(srv);
          }
        }
      }
      void probeTargets(topPerCountry).catch(() => {
        if (id === refreshId.current) setServerRefreshError(error => error ?? "Latency checks failed.");
      });

      // Android's SQLite cursor has a finite per-row capacity. Limit only the offline cache.
      const cachedProfiles: string[] = [];
      let cacheLength = 2;
      for (const server of parsed) {
        const entry = JSON.stringify(server);
        if (cacheLength + entry.length + 1 > 600_000) break;
        cachedProfiles.push(entry);
        cacheLength += entry.length + 1;
      }
      AsyncStorage.setItem(STORAGE_KEYS.cachedServers, "[" + cachedProfiles.join(",") + "]").catch(() => {});
    } catch {
      if (id !== refreshId.current) return;
      setServerRefreshError("Unable to refresh servers. Saved locations may be out of date.");
    } finally {
      if (id === refreshId.current) setLoadingServers(false);
    }
  }, [probeTargets]);

  const switching = useRef(false);
  const connect = useCallback(
    async (server?: VPNServer) => {
      const requested = server ?? selectedServer;
      const target = servers.find(s => s.id === requested?.id && s.countryShort === requested.countryShort);
      if (!target) {
        setConnectionError("Select a server first.");
        setRecoveryAction(null);
        return;
      }
      if (!target.ovpnConfigBase64) {
        setConnectionError("Selected server does not have an OpenVPN profile.");
        setRecoveryAction({
          label: "Choose Another Server",
          action: () => {},
        });
        return;
      }

      selectedServerRef.current = target;
      setSelectedServer(target);
      setConnectionError(null);
      setRecoveryAction(null);

      if (!isNativeVpnSupported) {
        setConnectionError("Built-in VPN tunnel requires the Android APK build.");
        return;
      }

      try {
        if ((await getVpnState())?.isBlockerActive) {
          const proceed = await new Promise<boolean>(resolve => Alert.alert(
            "Switch to VPN?", "Connecting will stop the standalone DNS blocker.",
            [{ text: "Cancel", onPress: () => resolve(false) }, { text: "Connect", onPress: () => resolve(true) }],
            { cancelable: false },
          ));
          if (!proceed) return;
        }
        const granted = await prepareVpn();
        if (!granted) {
          setStatus("disconnected");
          setStage("idle");
          setConnectionError("Android VPN permission was denied.");
          setRecoveryAction({
            label: "Grant Permission",
            action: () => connect(target),
          });
          return;
        }

        await connectVpn({
          ovpnBase64: target.ovpnConfigBase64,
          useVpnGateAuth: !target.custom,
          serverId: target.id,
          serverName: target.hostName || target.ip,
          countryLong: target.countryLong,
          countryShort: target.countryShort,
          protocolOverride: settings.protocol,
          customDnsEnabled: settings.customDns,
          customDnsServer: settings.dnsServer,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to start VPN connection.";
        setStatus("disconnected");
        setStage("error");
        setConnectionError(message);
        setRecoveryAction({
          label: "Retry Connection",
          action: () => connect(target),
        });
      }
    },
    [selectedServer, servers, settings]
  );

  const disconnect = useCallback(async () => {
    setConnectionError(null);
    setRecoveryAction(null);
    try {
      await disconnectVpn();
      const stopped = await waitForState(getVpnState, state => state.status === "disconnected");
      applyNativeState(stopped);
      return true;
    } catch (err) {
      setConnectionError(err instanceof Error ? err.message : "Failed to disconnect VPN.");
      return false;
    }
  }, [applyNativeState]);

  const switchServer = useCallback(
    async (newServer: VPNServer) => {
      if (switching.current) return;
      switching.current = true;
      try {
        const state = await getVpnState();
        if (!state) throw new Error("Android VPN state unavailable.");
        if (state.status !== "disconnected" && !(await disconnect())) return;
        await AsyncStorage.setItem(STORAGE_KEYS.selectedServer, JSON.stringify(newServer));
        await connect(newServer);
      } catch (err) {
        setConnectionError(err instanceof Error ? err.message : "Unable to switch servers.");
      } finally {
        switching.current = false;
      }
    },
    [disconnect, connect]
  );

  const exportProfile = useCallback(async () => {
    if (exportInProgress.current) return;
    if (!selectedServer?.ovpnConfigBase64) {
      Alert.alert("Profile unavailable", "Choose another server and try again.");
      return;
    }
    exportInProgress.current = true;
    setExporting(true);
    try {
      if (!FileSystem.cacheDirectory || !(await Sharing.isAvailableAsync())) {
        throw new Error("This device cannot share VPN profiles.");
      }
      const name = selectedServer.ip.replace(/[^a-zA-Z0-9.-]/g, "_");
      const uri = FileSystem.cacheDirectory + "veilora-" + name + ".ovpn";
      await FileSystem.writeAsStringAsync(uri, selectedServer.ovpnConfigBase64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await Sharing.shareAsync(uri, {
        mimeType: "application/x-openvpn-profile",
        dialogTitle: "Open profile in a VPN client",
        UTI: "public.text",
      });
    } catch (error) {
      Alert.alert("Could not share profile", error instanceof Error ? error.message : "Try again.");
    } finally {
      exportInProgress.current = false;
      setExporting(false);
    }
  }, [selectedServer]);

  const selectServer = useCallback(async (server: VPNServer) => {
    // Selecting a server MUST NEVER silently start or interrupt a tunnel.
    selectedServerRef.current = server;
    setSelectedServer(server);
    setServerRefreshError(error => error === unavailableCountry ? null : error);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.selectedServer, JSON.stringify(server));
    } catch { setRestoreError("Could not save the selected server."); }
  }, []);

  const addCustomServer = useCallback(async (server: VPNServer) => {
    if (!server.custom || !server.hostName.trim()) throw Error("Enter a profile name.");
    const next = [server, ...customServers.filter((item) => item.id !== server.id)];
    const serialized = JSON.stringify(next);
    if (serialized.length > 1_500_000) throw new Error("The saved profile list is full.");
    await AsyncStorage.setItem(STORAGE_KEYS.customServers, serialized);
    setCustomServers(next);
    if (selectedServerRef.current?.id === server.id) await selectServer(server);
  }, [customServers, selectServer]);

  const removeCustomServer = useCallback(async (id: string) => {
    if (statusRef.current !== "disconnected") throw Error("Disconnect before removing a profile.");
    const next = customServers.filter(server => server.id !== id);
    if (next.length === customServers.length) return;
    if (selectedServerRef.current?.id === id) {
      await AsyncStorage.removeItem(STORAGE_KEYS.selectedServer);
      selectedServerRef.current = null;
      setSelectedServer(null);
    }
    await AsyncStorage.setItem(STORAGE_KEYS.customServers, JSON.stringify(next));
    setCustomServers(next);
  }, [customServers]);

  const availableCountries = useMemo<CountryGroup[]>(() => {
    const map = new Map<string, CountryGroup>();
    for (const s of servers) {
      if (!s.countryShort) continue;
      const code = s.countryShort.toUpperCase();
      const existing = map.get(code);
      if (!existing) {
        map.set(code, {
          countryCode: code,
          countryName: s.countryLong || code,
          serverCount: 1,
          bestServer: s,
          minPing: s.ping,
        });
      } else {
        existing.serverCount += 1;
        if (s.ping > 0 && (existing.minPing <= 0 || s.ping < existing.minPing)) {
          existing.minPing = s.ping;
          existing.bestServer = s;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => (a.minPing > 0 ? a.minPing : Infinity) - (b.minPing > 0 ? b.minPing : Infinity));
  }, [servers]);

  const selectCountry = useCallback(
    (countryCode: string) => {
      const code = countryCode.toUpperCase();
      const group = availableCountries.find((c) => c.countryCode === code);
      if (group) {
        selectServer(group.bestServer);
      }
    },
    [availableCountries, selectServer]
  );

  const updateSettings = useCallback(async (patch: Partial<VPNSettings>) => {
    setSettings((prev) => {
      const next = normalizeSettings({ ...prev, ...patch });
      AsyncStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const openVPNSettings = useCallback(async () => {
    if (Platform.OS === "android") {
      try {
        await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.VPN_SETTINGS);
      } catch {
        Linking.openSettings();
      }
    } else {
      Linking.openSettings();
    }
  }, []);

  const dismissError = useCallback(() => {
    setConnectionError(null);
    setRecoveryAction(null);
  }, []);

  const readableStage = formatReadableStage(stage);

  return (
    <VPNContext.Provider
      value={{
        status,
        stage,
        readableStage,
        connectionError,
        recoveryAction,
        tunnelInfo,
        nativeSupported: isNativeVpnSupported,
        exporting,
        selectedServer,
        activeServer,
        servers,
        availableCountries,
        loadingServers,
        serverRefreshError: [restoreError, serverRefreshError].filter(Boolean).join(". ") || null,
        serverSearchQuery,
        setServerSearchQuery,
        settings,
        connect,
        disconnect,
        switchServer,
        exportProfile,
        selectServer,
        addCustomServer,
        removeCustomServer,
        selectCountry,
        refreshServers,
        probeCountryServers,
        updateSettings,
        openVPNSettings,
        dismissError,
      }}
    >
      {children}
    </VPNContext.Provider>
  );
}

export function useVPN() {
  const ctx = useContext(VPNContext);
  if (!ctx) throw new Error("useVPN must be used within VPNProvider");
  return ctx;
}
