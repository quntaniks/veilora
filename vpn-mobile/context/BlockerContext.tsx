import * as IntentLauncher from "expo-intent-launcher";
import React, { createContext, useCallback, useContext, useState } from "react";
import { Linking, Platform } from "react-native";

export type ProbeResult = "untested" | "blocked" | "reachable";

interface BlockerContextValue {
  probeResult: ProbeResult;
  probing: boolean;
  openDnsSettings: () => Promise<void>;
  testProtection: () => Promise<boolean>;
  dnsHost: string;
}

const DNS_HOST = "dns.adguard-dns.com";

const BlockerContext = createContext<BlockerContextValue | null>(null);

export function BlockerProvider({ children }: { children: React.ReactNode }) {
  const [probeResult, setProbeResult] = useState<ProbeResult>("untested");
  const [probing, setProbing] = useState(false);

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

  // Real network probe to verify whether ad/tracker DNS sinking is active on the device.
  const testProtection = useCallback(async (): Promise<boolean> => {
    setProbing(true);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      await fetch("https://pagead2.googlesyndication.com/favicon.ico", {
        signal: controller.signal,
        mode: "no-cors",
      });
      clearTimeout(timeoutId);
      setProbeResult("reachable");
      return false;
    } catch {
      setProbeResult("blocked");
      return true;
    } finally {
      setProbing(false);
    }
  }, []);

  return (
    <BlockerContext.Provider
      value={{
        probeResult,
        probing,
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
