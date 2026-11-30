import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Alert, Linking, Platform } from "react-native";

import {
  connectVpn,
  disconnectVpn,
  getVpnState,
  isNativeVpnSupported,
  NativeTunnelStatus,
  NativeVpnState,
  prepareVpn,
  subscribeVpnState,
} from "@/modules/veilora-vpn";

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

interface VPNContextValue {
  status: VPNStatus;
  stage: string;
  connectionError: string | null;
  tunnelInfo: TunnelTelemetry;
  nativeSupported: boolean;
  exporting: boolean;
  selectedServer: VPNServer | null;
  servers: VPNServer[];
  loadingServers: boolean;
  settings: VPNSettings;
  connect: (server?: VPNServer) => Promise<void>;
  disconnect: () => Promise<void>;
  exportProfile: () => Promise<void>;
  selectServer: (server: VPNServer) => void;
  refreshServers: () => Promise<void>;
  updateSettings: (patch: Partial<VPNSettings>) => void;
  openVPNSettings: () => Promise<void>;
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

export function VPNProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<VPNStatus>("disconnected");
  const [stage, setStage] = useState<string>("idle");
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [tunnelInfo, setTunnelInfo] = useState<TunnelTelemetry>(EMPTY_TUNNEL_INFO);

  const [exporting, setExporting] = useState(false);
  const exportInProgress = useRef(false);
  const [selectedServer, setSelectedServer] = useState<VPNServer | null>(null);
  const [servers, setServers] = useState<VPNServer[]>([]);
  const [loadingServers, setLoadingServers] = useState(false);
  const [settings, setSettings] = useState<VPNSettings>(DEFAULT_SETTINGS);

  const applyNativeState = useCallback((nativeState: NativeVpnState) => {
    setStatus(nativeState.status);
    setStage(nativeState.stage || "idle");
    setConnectionError(nativeState.error ?? null);
    setTunnelInfo({
      localIp: nativeState.localIp ?? null,
      dnsServers: Array.isArray(nativeState.dnsServers) ? nativeState.dnsServers : [],
      bytesIn: nativeState.bytesIn ?? 0,
      bytesOut: nativeState.bytesOut ?? 0,
      connectedAt: nativeState.connectedAt ?? null,
    });
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeVpnState(applyNativeState);
    (async () => {
      try {
        const [savedSettings, savedServer, cachedServers, nativeState] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.settings),
          AsyncStorage.getItem(STORAGE_KEYS.selectedServer),
          AsyncStorage.getItem(STORAGE_KEYS.cachedServers),
          getVpnState(),
        ]);
        if (savedSettings) setSettings(normalizeSettings(JSON.parse(savedSettings)));
        if (savedServer) setSelectedServer(JSON.parse(savedServer));
        if (cachedServers) {
          const list = JSON.parse(cachedServers);
          if (Array.isArray(list) && list.length > 0) setServers(list);
        }
        if (nativeState) {
          applyNativeState(nativeState);
        }
      } catch {}
    })();
    refreshServers();
    return unsubscribe;
  }, [applyNativeState]);

  const refreshServers = useCallback(async () => {
    setLoadingServers(true);
    try {
      const res = await fetch("https://www.vpngate.net/api/iphone/", {
        headers: { "User-Agent": "Veilora/1.0" },
      });
      const text = await res.text();
      const lines = text.split("\n").filter((l) => l && !l.startsWith("*") && !l.startsWith("#"));
      const parsed: VPNServer[] = lines
        .map((line) => {
          const cols = line.split(",");
          if (cols.length < 15) return null;
          const ping = parseInt(cols[3] ?? "999", 10);
          const speed = Math.round(parseInt(cols[4] ?? "0", 10) / 1_000_000);
          const score = parseInt(cols[2] ?? "0", 10);
          const b64 = cols[14] ? cols[14].trim() : undefined;
          return {
            id: cols[1] ?? "",
            hostName: cols[0] ?? "",
            ip: cols[1] ?? "",
            countryLong: cols[5] ?? "",
            countryShort: cols[6] ?? "",
            ping: isNaN(ping) ? 999 : ping,
            speedMbps: isNaN(speed) ? 0 : speed,
            sessions: parseInt(cols[7] ?? "0", 10),
            operator: cols[12] ?? "VPNGATE",
            score: isNaN(score) ? 0 : score,
            ovpnConfigBase64: b64,
          } as VPNServer;
        })
        .filter(Boolean)
        .filter((s) => s!.ip && s!.ping < 600)
        .sort((a, b) => (b?.score ?? 0) - (a?.score ?? 0))
        .slice(0, 50) as VPNServer[];

      if (parsed.length > 0) {
        setServers(parsed);
        setSelectedServer((prev) => prev ?? parsed[0]);
        AsyncStorage.setItem(STORAGE_KEYS.cachedServers, JSON.stringify(parsed)).catch(() => {});
      }
    } catch (err) {
      console.warn("Failed to fetch VPNGate servers:", err);
    } finally {
      setLoadingServers(false);
    }
  }, []);

  const connect = useCallback(
    async (server?: VPNServer) => {
      const target = server ?? selectedServer ?? servers[0];
      if (!target) {
        setConnectionError("Select a server first.");
        return;
      }
      if (!target.ovpnConfigBase64) {
        setConnectionError("Selected server does not have an OpenVPN profile.");
        return;
      }

      setSelectedServer(target);
      setConnectionError(null);

      if (!isNativeVpnSupported) {
        setConnectionError("Built-in VPN tunnel requires the Android APK build.");
        return;
      }

      try {
        const granted = await prepareVpn();
        if (!granted) {
          setStatus("disconnected");
          setStage("idle");
          setConnectionError("Android VPN permission was denied.");
          return;
        }

        await connectVpn({
          ovpnBase64: target.ovpnConfigBase64,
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
      }
    },
    [selectedServer, servers, settings]
  );

  const disconnect = useCallback(async () => {
    setStatus("disconnected");
    setStage("idle");
    try {
      await disconnectVpn();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to disconnect VPN.";
      setConnectionError(message);
    }
  }, []);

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
    setSelectedServer(server);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.selectedServer, JSON.stringify(server));
    } catch {}
  }, []);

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

  return (
    <VPNContext.Provider
      value={{
        status,
        stage,
        connectionError,
        tunnelInfo,
        nativeSupported: isNativeVpnSupported,
        exporting,
        selectedServer,
        servers,
        loadingServers,
        settings,
        connect,
        disconnect,
        exportProfile,
        selectServer,
        refreshServers,
        updateSettings,
        openVPNSettings,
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
