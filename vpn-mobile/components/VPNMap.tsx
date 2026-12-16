import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, View, useColorScheme, useWindowDimensions } from "react-native";
import { Surface, Text } from "react-native-paper";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { SvgXml } from "react-native-svg";

import { CountryFlag } from "@/components/CountryFlag";
import {
  COUNTRY_PIN_COORDS,
  PROTON_WORLD_SVG_RAW,
} from "@/constants/worldSvg";
import type { ActiveTunnelServer, VPNServer } from "@/context/VPNContext";
import { useColors } from "@/hooks/useColors";

interface VPNMapProps {
  selectedServer: VPNServer | ActiveTunnelServer | null;
  status: "disconnected" | "connecting" | "connected";
}

export function VPNMap({ selectedServer, status }: VPNMapProps) {
  const colors = useColors();
  const scheme = useColorScheme();
  const isDark = scheme === "dark";
  const reducedMotion = useReducedMotion();
  const { height: windowHeight } = useWindowDimensions();

  const mapHeight =
    windowHeight <= 680
      ? 240
      : Math.min(Math.max(Math.round(windowHeight * 0.40), 290), 370);

  const [currentLocation, setCurrentLocation] = useState<{
    countryCode: string;
    countryName: string;
  } | null>(null);

  const needsLocation = status === "disconnected" && !selectedServer;
  useEffect(() => {
    if (!needsLocation) return;
    setCurrentLocation(null);
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    (async () => {
      try {
        const res = await fetch("https://ipwho.is/", { signal: controller.signal });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data?.success && data?.country_code && data?.country) {
            setCurrentLocation({
              countryCode: String(data.country_code).toUpperCase(),
              countryName: String(data.country),
            });
            return;
          }
        }
      } catch {
        // Fallback below
      }
      try {
        const res = await fetch("https://ipapi.co/json/", { signal: controller.signal });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data?.country_code && data?.country_name) {
            setCurrentLocation({
              countryCode: String(data.country_code).toUpperCase(),
              countryName: String(data.country_name),
            });
          }
        }
      } catch {
        // Keep fallback to selectedServer if offline
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [needsLocation]);

  const showCurrentLocation = needsLocation && currentLocation !== null;
  const countryCode = showCurrentLocation
    ? currentLocation.countryCode
    : (selectedServer?.countryShort ?? "").trim().toUpperCase();
  const pinData = COUNTRY_PIN_COORDS[countryCode];
  const routeLabel = showCurrentLocation
    ? "Current · " + currentLocation.countryName
    : selectedServer?.countryLong || "Location unavailable";

  const beaconColor =
    status === "connected"
      ? colors.connected
      : status === "connecting"
      ? colors.connecting
      : colors.disconnected;

  const mapOpacity = useSharedValue(1);
  const mapScale = useSharedValue(1);
  const badgeTranslateY = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) return;
    mapOpacity.value = 0.74;
    mapScale.value = 1.03;
    badgeTranslateY.value = 4;
    mapOpacity.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) });
    mapScale.value = withSpring(1, { damping: 24, stiffness: 250, mass: 0.8 });
    badgeTranslateY.value = withSpring(0, { damping: 22, stiffness: 300, mass: 0.7 });
  }, [countryCode, reducedMotion, mapOpacity, mapScale, badgeTranslateY]);

  const ripple1 = useSharedValue(0);
  const ripple2 = useSharedValue(0);
  const ripple3 = useSharedValue(0);
  const dotScale = useSharedValue(1);
  const haloOpacity = useSharedValue(0.28);

  useEffect(() => {
    cancelAnimation(ripple1);
    cancelAnimation(ripple2);
    cancelAnimation(ripple3);
    cancelAnimation(haloOpacity);

    if (reducedMotion) {
      ripple1.value = 0;
      ripple2.value = 0;
      ripple3.value = 0;
      dotScale.value = 1;
      haloOpacity.value = status === "connected" ? 0.36 : 0.24;
      return;
    }

    const cycleMs = status === "connecting" ? 1350 : 2200;
    const stepMs = Math.round(cycleMs / 3);

    ripple1.value = 0;
    ripple2.value = 0;
    ripple3.value = 0;
    ripple1.value = withRepeat(
      withTiming(1, { duration: cycleMs, easing: Easing.out(Easing.cubic) }),
      -1,
      false
    );
    ripple2.value = withDelay(
      stepMs,
      withRepeat(
        withTiming(1, { duration: cycleMs, easing: Easing.out(Easing.cubic) }),
        -1,
        false
      )
    );
    ripple3.value = withDelay(
      stepMs * 2,
      withRepeat(
        withTiming(1, { duration: cycleMs, easing: Easing.out(Easing.cubic) }),
        -1,
        false
      )
    );

    if (status === "connecting") {
      dotScale.value = withRepeat(
        withSequence(
          withTiming(1.16, { duration: 675, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.95, { duration: 675, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
      haloOpacity.value = 0.36;
    } else if (status === "connected") {
      dotScale.value = withSequence(
        withSpring(1.24, { damping: 13, stiffness: 340 }),
        withSpring(1, { damping: 18, stiffness: 260 })
      );
      haloOpacity.value = withRepeat(
        withSequence(
          withTiming(0.45, { duration: 1600, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.24, { duration: 1600, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
    } else {
      dotScale.value = withSpring(1, { damping: 20, stiffness: 280 });
      haloOpacity.value = withTiming(0.28, { duration: 220 });
    }
  }, [status, reducedMotion, ripple1, ripple2, ripple3, dotScale, haloOpacity]);

  const mapAnimStyle = useAnimatedStyle(() => ({
    opacity: mapOpacity.value,
    transform: [{ scale: mapScale.value }],
  }));

  const badgeAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -68 + badgeTranslateY.value }],
  }));

  const ripple1Style = useAnimatedStyle(() => ({
    opacity: (1 - ripple1.value) * (status === "connecting" ? 0.78 : 0.52),
    transform: [{ scale: 0.45 + ripple1.value * 1.65 }],
  }));

  const ripple2Style = useAnimatedStyle(() => ({
    opacity: (1 - ripple2.value) * (status === "connecting" ? 0.72 : 0.48),
    transform: [{ scale: 0.45 + ripple2.value * 1.65 }],
  }));

  const ripple3Style = useAnimatedStyle(() => ({
    opacity: (1 - ripple3.value) * (status === "connecting" ? 0.65 : 0.44),
    transform: [{ scale: 0.45 + ripple3.value * 1.65 }],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
  }));

  const dotAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: dotScale.value }],
  }));

  const mapSvg = useMemo(() => {
    const targetCountryName = pinData?.name;

    const viewW = 185;
    const viewH = 175;
    const viewBox = pinData
      ? `${pinData.x - viewW / 2} ${pinData.y - viewH / 2} ${viewW} ${viewH}`
      : "0 0 1538.434 700";

    const landFill = isDark ? "#1a1c1e" : "#e2e4e0";
    const landStroke = isDark ? "#121316" : "#d0d3cd";
    const activeFill = isDark ? "#2d3235" : "#cdd4d0";
    const activeStroke = isDark ? "#202426" : "#b8c2bd";

    let svg = PROTON_WORLD_SVG_RAW.replace(
      /fill="#3F3B4C"/g,
      `fill="${landFill}" stroke="${landStroke}" stroke-width="0.5"`
    );

    if (targetCountryName) {
      const countryRegex = new RegExp(
        `(<g id="${targetCountryName}"[^>]*>)([\\s\\S]*?)(<\\/g>)`
      );
      svg = svg.replace(countryRegex, (_, open, body, close) => {
        const highlightedBody = body.replace(
          new RegExp(`fill="${landFill}"`, "g"),
          `fill="${activeFill}" stroke="${activeStroke}" stroke-width="0.7"`
        );
        return `${open}${highlightedBody}${close}`;
      });
    }

    return svg.replace(
      /<svg[^>]*>/,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="100%" height="100%">`
    );
  }, [pinData, isDark]);

  const discBg = isDark ? "#18191d" : "#ffffff";
  const fadeTransparent = isDark ? "rgba(18, 19, 22, 0)" : "rgba(248, 248, 246, 0)";

  return (
    <View
      style={[styles.container, { height: mapHeight, backgroundColor: colors.background }]}
      accessible={true}
      accessibilityRole="image"
      accessibilityLabel={pinData ? `World map: ${routeLabel}` : "World map, location unavailable"}
    >
      <Animated.View style={[StyleSheet.absoluteFill, mapAnimStyle]}>
        <SvgXml xml={mapSvg} width="100%" height="100%" />
      </Animated.View>

      <LinearGradient
        pointerEvents="none"
        colors={[colors.background, fadeTransparent]}
        style={styles.topFade}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[fadeTransparent, colors.background]}
        style={styles.bottomFade}
      />

      {pinData && <View pointerEvents="none" style={styles.beaconCenter}>
        <Animated.View
          style={[
            styles.pulseRing,
            { borderColor: beaconColor, backgroundColor: beaconColor + "38" },
            ripple1Style,
          ]}
        />
        <Animated.View
          style={[
            styles.pulseRing,
            { borderColor: beaconColor, backgroundColor: beaconColor + "30" },
            ripple2Style,
          ]}
        />
        <Animated.View
          style={[
            styles.pulseRing,
            { borderColor: beaconColor, backgroundColor: beaconColor + "28" },
            ripple3Style,
          ]}
        />
        <Animated.View
          style={[styles.beaconAura, { backgroundColor: beaconColor }, haloStyle]}
        />
        <Animated.View style={[styles.beaconCore, { backgroundColor: beaconColor }, dotAnimStyle]} />
      </View>}

      {pinData && <Animated.View pointerEvents="none" style={[styles.routeBadgeAnchor, badgeAnimStyle]}>
        <Surface
          elevation={2}
          style={[
            styles.routeBadge,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <CountryFlag code={countryCode} width={16} height={12} borderRadius={2} />
          <Text
            variant="labelMedium"
            style={{ color: colors.foreground, fontWeight: "600" }}
            numberOfLines={1}
          >
            {routeLabel}
          </Text>
        </Surface>
      </Animated.View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  topFade: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 60,
    zIndex: 1,
  },
  bottomFade: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 80,
    zIndex: 1,
  },
  beaconCenter: {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: 96,
    height: 96,
    marginLeft: -48,
    marginTop: -48,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  pulseRing: {
    position: "absolute",
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 3.5,
  },
  beaconAura: {
    position: "absolute",
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  beaconCore: {
    width: 16,
    height: 16,
    borderRadius: 8,
    elevation: 4,
  },
  routeBadgeAnchor: {
    position: "absolute",
    top: "50%",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 3,
  },
  routeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: "75%",
  },
});
