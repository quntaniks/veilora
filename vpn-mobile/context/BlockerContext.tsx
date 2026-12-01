import AsyncStorage from "@react-native-async-storage/async-storage";
import * as IntentLauncher from "expo-intent-launcher";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { Alert, Linking, Platform } from "react-native";

import {
  addCustomRule,
  getCustomRules,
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
  bandwidthSavedKb: number;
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
  testProtection: () => Promise<boolean>;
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
  enabled: "@blocker/enabled",
  categories: "@blocker/categories",
  stats: "@blocker/stats",
};

const DNS_HOST = "dns.adguard-dns.com";

const BlockerContext = createContext<BlockerContextValue | null>(null);

export function BlockerProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabled] = useState(true);
  const [categories, setCategories] = useState<BlockCategory[]>(INITIAL_CATEGORIES);
  const [stats, setStats] = useState<BlockerStats>({
    adsBlocked: 0,
    trackersBlocked: 0,
    bandwidthSavedKb: 0,
    totalRequests: 0,
  });
  const [recentBlocked, setRecentBlocked] = useState<BlockedEntry[]>([]);
  const [customRules, setCustomRules] = useState<CustomRuleItem[]>([]);
  const [activeRulesCount, setActiveRulesCount] = useState<number>(337);

  // Sync with native state
  const applyNativeState = useCallback((nativeState: NativeVpnState) => {
    if (typeof nativeState.isBlockerActive === "boolean") {
      setEnabled(nativeState.isBlockerActive);
    }
    if (typeof nativeState.activeRulesCount === "number" && nativeState.activeRulesCount > 0) {
      setActiveRulesCount(nativeState.activeRulesCount);
    }
    if (typeof nativeState.adsBlockedCount === "number" || typeof nativeState.trackersBlockedCount === "number") {
      const ads = nativeState.adsBlockedCount ?? stats.adsBlocked;
      const trackers = nativeState.trackersBlockedCount ?? stats.trackersBlocked;
      const total = (nativeState.queriesTotalCount ?? stats.totalRequests);
      setStats((prev) => ({
        ...prev,
        adsBlocked: ads,
        trackersBlocked: trackers,
        totalRequests: Math.max(prev.totalRequests, total),
        bandwidthSavedKb: (ads + trackers) * 35,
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
  }, [stats.adsBlocked, stats.trackersBlocked, stats.totalRequests]);

  useEffect(() => {
    (async () => {
      try {
        const [savedEnabled, savedCategories, savedStats, nativeState, rulesDetailed, engineStats, recent] =
          await Promise.all([
            AsyncStorage.getItem(STORAGE_KEYS.enabled),
            AsyncStorage.getItem(STORAGE_KEYS.categories),
            AsyncStorage.getItem(STORAGE_KEYS.stats),
            getVpnState(),
            getCustomRulesDetailed(),
            getEngineStats(),
            getNativeRecentBlocked(50),
          ]);
        if (savedEnabled !== null) setEnabled(savedEnabled === "true");
        if (savedCategories) {
          const parsed = JSON.parse(savedCategories) as BlockCategory[];
          setCategories(parsed);
          const enabledIds = parsed.filter((c) => c.enabled).map((c) => c.id);
          setFilterCategories(enabledIds).catch(() => {});
        } else {
          setFilterCategories(["ads", "trackers", "malware", "custom"]).catch(() => {});
        }
        if (savedStats) setStats(JSON.parse(savedStats));
        if (rulesDetailed && rulesDetailed.length > 0) setCustomRules(rulesDetailed);
        if (engineStats) {
          setActiveRulesCount(engineStats.activeRuleCount);
          setStats((prev) => ({
            adsBlocked: Math.max(prev.adsBlocked, engineStats.adsBlocked),
            trackersBlocked: Math.max(prev.trackersBlocked, engineStats.trackersBlocked),
            bandwidthSavedKb: Math.max(prev.bandwidthSavedKb, engineStats.bandwidthSavedKb),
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

  const toggle = useCallback(async () => {
    const next = !enabled;
    setEnabled(next);
    AsyncStorage.setItem(STORAGE_KEYS.enabled, String(next)).catch(() => {});

    if (isNativeVpnSupported) {
      try {
        if (next) {
          const granted = await prepareVpn();
          if (granted) {
            await startBlocker();
          } else {
            setEnabled(false);
            Alert.alert("Permission Required", "Please allow VPN permission to enable automated ad blocking.");
          }
        } else {
          await stopBlocker();
        }
      } catch (err) {
        console.warn("Failed to toggle native blocker:", err);
      }
    }
  }, [enabled]);

  const toggleCategory = useCallback(async (id: string) => {
    setCategories((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c));
      AsyncStorage.setItem(STORAGE_KEYS.categories, JSON.stringify(next)).catch(() => {});
      const activeIds = next.filter((c) => c.enabled).map((c) => c.id);
      setFilterCategories(activeIds).catch(() => {});
      return next;
    });
  }, []);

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
    const fresh = { adsBlocked: 0, trackersBlocked: 0, bandwidthSavedKb: 0, totalRequests: 0 };
    setStats(fresh);
    setRecentBlocked([]);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.stats, JSON.stringify(fresh));
    } catch {}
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

  // Real network probe to verify whether ad/tracker DNS sinking is active
  const testProtection = useCallback(async (): Promise<boolean> => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      await fetch("https://pagead2.googlesyndication.com/favicon.ico", {
        signal: controller.signal,
        mode: "no-cors",
      });
      clearTimeout(timeoutId);
      return false;
    } catch {
      setStats((prev) => {
        const next = {
          ...prev,
          adsBlocked: prev.adsBlocked + 1,
          totalRequests: prev.totalRequests + 1,
          bandwidthSavedKb: prev.bandwidthSavedKb + 35,
        };
        AsyncStorage.setItem(STORAGE_KEYS.stats, JSON.stringify(next)).catch(() => {});
        return next;
      });
      setRecentBlocked((prev) => [
        {
          id: Date.now().toString(),
          domain: "pagead2.googlesyndication.com",
          category: "ads",
          timestamp: Date.now(),
        },
        ...prev.slice(0, 19),
      ]);
      return true;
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
        testProtection,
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
