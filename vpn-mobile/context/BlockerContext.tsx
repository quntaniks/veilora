import { waitForState } from "@/services/tunnelTransition";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as IntentLauncher from "expo-intent-launcher";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
} from "react";
import { Alert, Linking, Platform } from "react-native";

import {
  addCustomRule,
  resetEngineStats,
  getCustomRulesDetailed,
  getEngineStats,
  getRecentBlocked as getNativeRecentBlocked,
  getVpnState,
  isNativeVpnSupported,
  NativeVpnState,
  prepareVpn,
  removeCustomRule,
  setFilterCategories,
  startBlocker,
  stopBlocker,
  subscribeVpnState,
  toggleCustomRule,
} from "@/modules/veilora-vpn";

export interface BlockCategory {
  id: string;
  label: string;
  description: string;
  icon: string;
  enabled: boolean;
  count: number;
}

export interface CustomRuleItem {
  text: string;
  enabled: boolean;
}

export interface BlockedEntry {
  id: string;
  domain: string;
  category: string;
  timestamp: number;
}

interface BlockerStats {
  adsBlocked: number;
  trackersBlocked: number;
  totalRequests: number;
}

interface BlockerContextValue {
  enabled: boolean;
  toggle: () => void;
  categories: BlockCategory[];
  toggleCategory: (id: string) => void;
  stats: BlockerStats;
  recentBlocked: BlockedEntry[];
  customRules: CustomRuleItem[];
  addRule: (rule: string) => Promise<boolean>;
  toggleRule: (rule: string, enabled: boolean) => Promise<boolean>;
  deleteRule: (rule: string) => Promise<boolean>;
  activeRulesCount: number;
  resetStats: () => void;
  openDnsSettings: () => Promise<void>;
  dnsHost: string;
}

const INITIAL_CATEGORIES: BlockCategory[] = [
  { id: "ads", label: "Advertisements", description: "Banner, video & pop-up ads", icon: "slash", enabled: true, count: 0 },
  { id: "trackers", label: "Trackers", description: "Analytics & behavioral tracking", icon: "eye-off", enabled: true, count: 0 },
  { id: "malware", label: "Malware & Phishing", description: "Known malicious domains", icon: "alert-triangle", enabled: true, count: 0 },
  { id: "social", label: "Social Widgets", description: "Embedded social media buttons", icon: "share-2", enabled: false, count: 0 },
  { id: "adult", label: "Adult Content", description: "Explicit & NSFW domains", icon: "shield-off", enabled: false, count: 0 },
];

const STORAGE_KEYS = {
  categories: "@blocker/categories",
};

const DNS_HOST = "dns.adguard-dns.com";

const BlockerContext = createContext<BlockerContextValue | null>(null);

export function BlockerProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabled] = useState(false);
  const [categories, setCategories] = useState<BlockCategory[]>(INITIAL_CATEGORIES);
  const [stats, setStats] = useState<BlockerStats>({
    adsBlocked: 0,
    trackersBlocked: 0,
    totalRequests: 0,
  });
  const [recentBlocked, setRecentBlocked] = useState<BlockedEntry[]>([]);
  const [customRules, setCustomRules] = useState<CustomRuleItem[]>([]);
  const [activeRulesCount, setActiveRulesCount] = useState<number>(0);

  // Sync with native state
  const applyNativeState = useCallback((nativeState: NativeVpnState) => {
    if (typeof nativeState.isBlockerActive === "boolean") {
      setEnabled(nativeState.isBlockerActive);
    }
    if (nativeState.isBlockerActive && typeof nativeState.activeRulesCount === "number") {
      setActiveRulesCount(nativeState.activeRulesCount);
    }
    if (nativeState.isBlockerActive) {
      setStats(prev => ({
        adsBlocked: nativeState.adsBlockedCount ?? prev.adsBlocked,
        trackersBlocked: nativeState.trackersBlockedCount ?? prev.trackersBlocked,
        totalRequests: nativeState.queriesTotalCount ?? prev.totalRequests,
      }));

      // Update category counts
      setCategories((prev) =>
        prev.map((c) => {
          if (c.id === "ads" && typeof nativeState.adsBlockedCount === "number") {
            return { ...c, count: nativeState.adsBlockedCount };
          }
          if (c.id === "trackers" && typeof nativeState.trackersBlockedCount === "number") {
            return { ...c, count: nativeState.trackersBlockedCount };
          }
          if (c.id === "malware" && typeof nativeState.malwareBlockedCount === "number") {
            return { ...c, count: nativeState.malwareBlockedCount };
          }
          return c;
        })
      );
    }
    if (nativeState.lastBlockedDomain) {
      const dom = nativeState.lastBlockedDomain;
      const cat = nativeState.lastBlockedCategory || "ads";
      setRecentBlocked((prev) => {
        if (prev[0]?.domain === dom) return prev;
        return [
          {
            id: Date.now().toString(),
            domain: dom,
            category: cat,
            timestamp: Date.now(),
          },
          ...prev.slice(0, 49),
        ];
      });
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [savedCategories, nativeState, rulesDetailed, engineStats, recent] =
          await Promise.all([
            AsyncStorage.getItem(STORAGE_KEYS.categories),
            getVpnState(),
            getCustomRulesDetailed(),
            getEngineStats(),
            getNativeRecentBlocked(50),
          ]);
        if (savedCategories) {
          const parsed = JSON.parse(savedCategories) as BlockCategory[];
          setCategories(parsed);
          const enabledIds = parsed.filter((c) => c.enabled).map((c) => c.id);
          setFilterCategories(enabledIds).catch(() => {});
        } else {
          setFilterCategories(["ads", "trackers", "malware", "custom"]).catch(() => {});
        }
        if (rulesDetailed && rulesDetailed.length > 0) setCustomRules(rulesDetailed);
        if (engineStats) {
          setActiveRulesCount(engineStats.activeRuleCount);
          setStats((prev) => ({
            adsBlocked: Math.max(prev.adsBlocked, engineStats.adsBlocked),
            trackersBlocked: Math.max(prev.trackersBlocked, engineStats.trackersBlocked),
            totalRequests: Math.max(prev.totalRequests, engineStats.totalQueries),
          }));
        }
        if (recent && recent.length > 0) {
          setRecentBlocked(
            recent.map((r) => ({
              id: r.id,
              domain: r.domain,
              category: r.category,
              timestamp: r.timestamp,
            }))
          );
        }
        if (nativeState) applyNativeState(nativeState);
      } catch {}
    })();

    const unsub = subscribeVpnState(applyNativeState);
    return unsub;
  }, [applyNativeState]);

  const changing = useRef(false);
  const toggle = useCallback(async () => {
    if (changing.current) return;
    changing.current = true;
    try {
      const state = await getVpnState();
      if (!isNativeVpnSupported || !state) throw new Error("DNS blocking requires the Android app.");
      const next = !state.isBlockerActive;
      if (next && state.status !== "disconnected") {
        const proceed = await new Promise<boolean>(resolve => Alert.alert(
          "Disconnect VPN?", "Standalone DNS blocking replaces your VPN. Traffic will no longer use the VPN tunnel.",
          [{ text: "Cancel", onPress: () => resolve(false) }, { text: "Disconnect and enable", onPress: () => resolve(true) }],
          { cancelable: false },
        ));
        if (!proceed) return;
      }
      if (next) {
        if (!(await prepareVpn())) throw new Error("VPN permission was denied.");
        await startBlocker();
      } else {
        await stopBlocker();
      }
      applyNativeState(await waitForState(getVpnState, current => current.isBlockerActive === next));
    } catch (err) {
      const latest = await getVpnState().catch(() => null);
      if (latest) applyNativeState(latest);
      else setEnabled(false);
      Alert.alert("Shield could not change", err instanceof Error ? err.message : "Check Android VPN settings.");
    } finally {
      changing.current = false;
    }
  }, [applyNativeState]);

  const toggleCategory = useCallback(async (id: string) => {
    const next = categories.map(c => c.id === id ? { ...c, enabled: !c.enabled } : c);
    try {
      await setFilterCategories(next.filter(c => c.enabled).map(c => c.id));
      setCategories(next);
      await AsyncStorage.setItem(STORAGE_KEYS.categories, JSON.stringify(next));
    } catch {
      Alert.alert("Filter settings", "Could not apply or save the filter change. Please retry.");
    }
  }, [categories]);

  const addRule = useCallback(async (ruleText: string): Promise<boolean> => {
    const clean = ruleText.trim();
    if (!clean) return false;
    const ok = await addCustomRule(clean);
    if (ok) {
      setCustomRules((prev) => [
        ...prev.filter((r) => r.text !== clean),
        { text: clean, enabled: true },
      ]);
      setActiveRulesCount((prev) => prev + 1);
    }
    return ok;
  }, []);

  const toggleRule = useCallback(async (ruleText: string, enabled: boolean): Promise<boolean> => {
    const clean = ruleText.trim();
    if (!clean) return false;
    const ok = await toggleCustomRule(clean, enabled);
    if (ok) {
      setCustomRules((prev) =>
        prev.map((r) => (r.text === clean ? { ...r, enabled } : r))
      );
      setActiveRulesCount((prev) => (enabled ? prev + 1 : Math.max(0, prev - 1)));
    }
    return ok;
  }, []);

  const deleteRule = useCallback(async (ruleText: string): Promise<boolean> => {
    const clean = ruleText.trim();
    if (!clean) return false;
    const ok = await removeCustomRule(clean);
    if (ok) {
      setCustomRules((prev) => prev.filter((r) => r.text !== clean));
      setActiveRulesCount((prev) => Math.max(0, prev - 1));
    }
    return ok;
  }, []);

  const resetStats = useCallback(async () => {
    try {
      await resetEngineStats();
      setStats({ adsBlocked: 0, trackersBlocked: 0, totalRequests: 0 });
      setRecentBlocked([]);
      setCategories(prev => prev.map(c => ({ ...c, count: 0 })));
    } catch {
      Alert.alert("Statistics", "Unable to reset DNS counters.");
    }
  }, []);

  const openDnsSettings = useCallback(async () => {
    if (Platform.OS === "android") {
      try {
        await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.WIRELESS_SETTINGS);
      } catch {
        Linking.openSettings();
      }
    } else {
      Linking.openSettings();
    }
  }, []);

  return (
    <BlockerContext.Provider
      value={{
        enabled,
        toggle,
        categories,
        toggleCategory,
        stats,
        recentBlocked,
        customRules,
        addRule,
        toggleRule,
        deleteRule,
        activeRulesCount,
        resetStats,
        openDnsSettings,
        dnsHost: DNS_HOST,
      }}
    >
      {children}
    </BlockerContext.Provider>
  );
}

export function useBlocker() {
  const ctx = useContext(BlockerContext);
  if (!ctx) throw new Error("useBlocker must be used within BlockerProvider");
  return ctx;
}
