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
  trackersBlockedCount?: number;
  malwareBlockedCount?: number;
  queriesTotalCount?: number;
  lastBlockedDomain?: string | null;
  lastBlockedCategory?: string | null;
  activeRulesCount?: number;
}

export interface NativeBlockedItem {
  id: string;
  domain: string;
  category: string;
  matchedRule: string;
  timestamp: number;
}

export interface NativeEngineStats {
  totalQueries: number;
  adsBlocked: number;
  trackersBlocked: number;
  malwareBlocked: number;
  socialBlocked: number;
  adultBlocked: number;
  customBlocked: number;
  activeRuleCount: number;
}

export interface ConnectOptions {
  ovpnBase64: string;
  useVpnGateAuth?: boolean;
  serverId?: string;
  serverName?: string;
  countryLong?: string;
  countryShort?: string;
  protocolOverride?: "auto" | "openvpn-udp" | "openvpn-tcp";
  customDnsEnabled?: boolean;
  customDnsServer?: string;
}

export interface PingTarget {
  id: string;
  ip: string;
  port: number;
}

interface VeiloraVpnNativeModule {
  prepare(): Promise<boolean>;
  connect(options: ConnectOptions): Promise<void>;
  disconnect(): Promise<void>;
  openFilteredYoutube?(): Promise<void>;
  startBlocker(): Promise<void>;
  stopBlocker(): Promise<void>;
  getState(): Promise<NativeVpnState>;
  setFilterCategories(categories: string[]): Promise<boolean>;
  addCustomRule(rule: string): Promise<boolean>;
  toggleCustomRule(rule: string, enabled: boolean): Promise<boolean>;
  removeCustomRule(rule: string): Promise<boolean>;
  getCustomRules(): Promise<string[]>;
  getCustomRulesDetailed(): Promise<{ text: string; enabled: boolean }[]>;
  resetEngineStats(): Promise<void>;
  getEngineStats(): Promise<NativeEngineStats>;
  getRecentBlocked(limit?: number): Promise<NativeBlockedItem[]>;
  measurePings(targets: PingTarget[], timeoutMs?: number): Promise<Record<string, number>>;
  showUpdateNotification(version: string, releaseUrl: string, notes?: string): Promise<boolean>;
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

export const hasFilteredYoutube = typeof NativeModule?.openFilteredYoutube === "function";

export async function openFilteredYoutube() {
  if (!NativeModule?.openFilteredYoutube) throw new Error("Android update required");
  await NativeModule.openFilteredYoutube();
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

export async function setFilterCategories(categories: string[]): Promise<boolean> {
  if (!NativeModule) return false;
  return NativeModule.setFilterCategories(categories);
}

export async function addCustomRule(rule: string): Promise<boolean> {
  if (!NativeModule) return false;
  return NativeModule.addCustomRule(rule);
}

export async function toggleCustomRule(rule: string, enabled: boolean): Promise<boolean> {
  if (!NativeModule) return false;
  return NativeModule.toggleCustomRule(rule, enabled);
}

export async function removeCustomRule(rule: string): Promise<boolean> {
  if (!NativeModule) return false;
  return NativeModule.removeCustomRule(rule);
}

export async function getCustomRules(): Promise<string[]> {
  if (!NativeModule) return [];
  return NativeModule.getCustomRules();
}

export async function getCustomRulesDetailed(): Promise<{ text: string; enabled: boolean }[]> {
  if (!NativeModule) return [];
  return NativeModule.getCustomRulesDetailed();
}

export async function resetEngineStats(): Promise<void> {
  if (!NativeModule) throw new Error("Android DNS engine unavailable.");
  await NativeModule.resetEngineStats();
}

export async function getEngineStats(): Promise<NativeEngineStats | null> {
  if (!NativeModule) return null;
  return NativeModule.getEngineStats();
}

export async function getRecentBlocked(limit: number = 20): Promise<NativeBlockedItem[]> {
  if (!NativeModule) return [];
  return NativeModule.getRecentBlocked(limit);
}

export async function measurePings(
  targets: PingTarget[],
  timeoutMs: number = 1200
): Promise<Record<string, number>> {
  if (!NativeModule || targets.length === 0) return {};
  return NativeModule.measurePings(targets, timeoutMs);
}

export async function showUpdateNotification(
  version: string,
  releaseUrl: string,
  notes?: string
): Promise<boolean> {
  if (!NativeModule) return false;
  return NativeModule.showUpdateNotification(version, releaseUrl, notes);
}
