import { requireOptionalNativeModule, EventSubscription } from "expo-modules-core";

export type NativeTunnelStatus = "disconnected" | "connecting" | "connected";

export interface NativeVpnState {
  status: NativeTunnelStatus;
  stage: string;
  error: string | null;
  serverId: string | null;
  serverName: string | null;
  countryLong: string | null;
  countryShort: string | null;
  localIp: string | null;
  dnsServers: string[];
  bytesIn: number;
  bytesOut: number;
  connectedAt: number | null;
  isBlockerActive?: boolean;
  adsBlockedCount?: number;
  lastBlockedDomain?: string | null;
}

export interface ConnectOptions {
  ovpnBase64: string;
  serverId?: string;
  serverName?: string;
  countryLong?: string;
  countryShort?: string;
  protocolOverride?: "auto" | "openvpn-udp" | "openvpn-tcp";
  customDnsEnabled?: boolean;
  customDnsServer?: string;
}

interface VeiloraVpnNativeModule {
  prepare(): Promise<boolean>;
  connect(options: ConnectOptions): Promise<void>;
  disconnect(): Promise<void>;
  startBlocker(): Promise<void>;
  stopBlocker(): Promise<void>;
  getState(): Promise<NativeVpnState>;
  addListener(
    eventName: "onStateChange",
    listener: (state: NativeVpnState) => void
  ): EventSubscription;
}

const NativeModule = requireOptionalNativeModule<VeiloraVpnNativeModule>("VeiloraVpn");

export const isNativeVpnSupported = Boolean(NativeModule);

export async function prepareVpn(): Promise<boolean> {
  if (!NativeModule) {
    throw new Error("Native VPN tunnel is only available in the Android APK build.");
  }
  return NativeModule.prepare();
}

export async function connectVpn(options: ConnectOptions): Promise<void> {
  if (!NativeModule) {
    throw new Error("Native VPN tunnel is only available in the Android APK build.");
  }
  return NativeModule.connect(options);
}

export async function disconnectVpn(): Promise<void> {
  if (!NativeModule) {
    return;
  }
  return NativeModule.disconnect();
}

export async function startBlocker(): Promise<void> {
  if (!NativeModule) {
    throw new Error("Native blocker is only available in the Android APK build.");
  }
  return NativeModule.startBlocker();
}

export async function stopBlocker(): Promise<void> {
  if (!NativeModule) {
    return;
  }
  return NativeModule.stopBlocker();
}

export async function getVpnState(): Promise<NativeVpnState | null> {
  if (!NativeModule) {
    return null;
  }
  return NativeModule.getState();
}

export function subscribeVpnState(
  listener: (state: NativeVpnState) => void
): () => void {
  if (!NativeModule) {
    return () => {};
  }
  const sub = NativeModule.addListener("onStateChange", listener);
  return () => sub.remove();
}
