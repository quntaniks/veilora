import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIsFocused } from "@react-navigation/native";
import { AppState, StyleSheet, View, useWindowDimensions } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import { buildOrbitalGlobeHtml } from "@/constants/orbitalGlobeHtml";
import { COUNTRY_PIN_COORDS } from "@/constants/worldSvg";
import {
  useVPN,
  type ActiveTunnelServer,
  type VPNServer,
} from "@/context/VPNContext";
import { useColors } from "@/hooks/useColors";
import { getVpnState } from "@/modules/veilora-vpn";

interface VPNMapProps {
  selectedServer: VPNServer | ActiveTunnelServer | null;
  status: "disconnected" | "connecting" | "connected";
}

export function VPNMap({ selectedServer, status }: VPNMapProps) {
  const colors = useColors();
  const isDark = colors.dark;
  const reducedMotion = useReducedMotion();
  const focused = useIsFocused();
  const { availableCountries, selectCountry } = useVPN();
  const webViewRef = useRef<WebView>(null);
  const [loaded, setLoaded] = useState(false);

  const [foreground, setForeground] = useState(
    AppState.currentState === "active",
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) =>
      setForeground(state === "active"),
    );
    return () => sub.remove();
  }, []);

  const { height: windowHeight } = useWindowDimensions();
  const mapHeight =
    windowHeight <= 680
      ? 250
      : Math.min(Math.max(Math.round(windowHeight * 0.43), 310), 400);

  const [currentLocation, setCurrentLocation] = useState<{
    countryCode: string;
    countryName: string;
  } | null>(null);

  // Never use a VPN exit IP as the starting location. Keep only the country
  // in memory through connection and server changes.
  const needsLocation =
    !currentLocation && status === "disconnected" && focused && foreground;
  useEffect(() => {
    if (!needsLocation) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort(), 6000);
    void (async () => {
      if ((await getVpnState())?.status !== "disconnected" || signal.aborted)
        return;
      for (const url of ["https://ipwho.is/", "https://ipapi.co/json/"]) {
        if (signal.aborted) return;
        try {
          const response = await fetch(url, { signal });
          if (!response.ok) continue;
          const data = await response.json();
          const countryCode = String(data.country_code ?? "").toUpperCase();
          if (!COUNTRY_PIN_COORDS[countryCode] || data.success === false)
            continue;
          if (
            !signal.aborted &&
            (await getVpnState())?.status === "disconnected" &&
            !signal.aborted
          ) {
            setCurrentLocation({
              countryCode,
              countryName: data.country_name ?? data.country ?? countryCode,
            });
          }
          return;
        } catch {
          // Try the next geolocation provider.
        }
      }
    })().finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [needsLocation]);

  const html = useMemo(() => buildOrbitalGlobeHtml(), []);

  const originCode = currentLocation?.countryCode ?? "";
  const destinationCode = selectedServer?.countryShort?.toUpperCase() ?? "";
  const globeState =
    status === "connected"
      ? "live"
      : status === "connecting"
        ? "pending"
        : "preview";

  const countryCodes = useMemo(
    () => availableCountries.map((c) => c.countryCode.toUpperCase()),
    [availableCountries],
  );

  const animate = focused && foreground && !reducedMotion;
  const edgeBg = isDark ? "#121316" : "#070d16";

  const pushUpdate = useCallback(() => {
    if (!loaded || !webViewRef.current) return;
    const payload = JSON.stringify({
      origin: originCode,
      destination: destinationCode,
      state: globeState,
      codes: countryCodes,
      reduced: !animate,
      edgeBg,
    });
    webViewRef.current.injectJavaScript(
      `window.__updateGlobe && window.__updateGlobe(${payload}); true;`,
    );
  }, [loaded, originCode, destinationCode, globeState, countryCodes, animate, edgeBg]);

  useEffect(() => {
    pushUpdate();
  }, [pushUpdate]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      if (status !== "disconnected") return;
      try {
        const msg = JSON.parse(event.nativeEvent.data);
        if (msg?.type === "pick" && typeof msg.code === "string") {
          selectCountry(msg.code);
        }
      } catch {
        // Ignore malformed WebView messages.
      }
    },
    [status, selectCountry],
  );

  const destinationLabel = selectedServer?.countryLong || destinationCode;
  const accessibilityLabel = `3D Earth globe, ${status}. ${
    destinationLabel
      ? `${originCode ? `Route from ${currentLocation?.countryName || originCode} to ` : ""}${destinationLabel}`
      : "No relay selected"
  }`;

  return (
    <View
      style={[
        styles.frame,
        {
          height: mapHeight,
          marginHorizontal: isDark ? 0 : 14,
          borderRadius: isDark ? 0 : 20,
          borderWidth: isDark ? 0 : 1,
          borderColor: colors.border,
          backgroundColor: isDark ? "#121316" : "#060b14",
        },
      ]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <WebView
        ref={webViewRef}
        source={{ html }}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        style={styles.webview}
        onLoadEnd={() => setLoaded(true)}
        onMessage={handleMessage}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: "hidden",
  },
  webview: {
    flex: 1,
    backgroundColor: "transparent",
  },
});
