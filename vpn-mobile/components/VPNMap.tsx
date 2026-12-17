import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useMemo, useState } from "react";
import { useIsFocused } from "@react-navigation/native";
import { AppState, StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "react-native-paper";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  useAnimatedProps,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, G, Path, Use } from "react-native-svg";

import { atProgress, frameRoute } from "@/services/mapRoute";
import { getVpnState } from "@/modules/veilora-vpn";
import { CountryFlag } from "@/components/CountryFlag";
import {
  COUNTRY_PIN_COORDS,
  VEILORA_WORLD_SVG_RAW,
} from "@/constants/worldSvg";
import type { ActiveTunnelServer, VPNServer } from "@/context/VPNContext";
import { useColors } from "@/hooks/useColors";

// Parse the generated country paths once. Avoid rebuilding a 1.4 MB XML
// document on every server change and keep a single paint per attribute.
const countries = Array.from(
  VEILORA_WORLD_SVG_RAW.matchAll(/<g id="([^"]+)"><path [^>]*? d="([^"]+)"/g),
  ([, name, d], index) => ({ key: `${name}-${index}`, name, d }),
);

interface VPNMapProps {
  selectedServer: VPNServer | ActiveTunnelServer | null;
  status: "disconnected" | "connecting" | "connected";
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

export function VPNMap({ selectedServer, status }: VPNMapProps) {
  const colors = useColors();
  const isDark = colors.dark;
  const reducedMotion = useReducedMotion();
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(
    AppState.currentState === "active",
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) =>
      setForeground(state === "active"),
    );
    return () => sub.remove();
  }, []);
  const animate = focused && foreground && !reducedMotion;
  const [width, setWidth] = useState(0);
  const { height: windowHeight } = useWindowDimensions();

  const mapHeight =
    windowHeight <= 680
      ? 240
      : Math.min(Math.max(Math.round(windowHeight * 0.4), 290), 370);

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
          break;
        } catch {
          // Offline: the bundled map and server marker remain available.
        }
      }
    })()
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [needsLocation]);

  const originCode = currentLocation?.countryCode ?? "";
  const countryCode = selectedServer?.countryShort?.trim().toUpperCase() ?? "";
  const from = COUNTRY_PIN_COORDS[originCode];
  const pinData = COUNTRY_PIN_COORDS[countryCode];
  const frame = useMemo(
    () => frameRoute(Math.max(1, width), mapHeight, from, pinData),
    [width, mapHeight, from, pinData],
  );
  const { start, end, control, route } = frame;
  const preview = status === "disconnected";
  const accent = preview
    ? isDark
      ? "#91B6D6"
      : "#325B84"
    : status === "connecting"
      ? isDark
        ? "#FFCA77"
        : "#985200"
      : colors.primary;
  const source = isDark ? "#E2F1FF" : "#24466B";
  const distance =
    Math.hypot(control.x - start.x, control.y - start.y) +
    Math.hypot(control.x - end.x, control.y - end.y);
  const draw = useSharedValue(1);
  const travel = useSharedValue(0);
  const pulse = useSharedValue(0);
  const reveal = useSharedValue(1);
  useEffect(() => {
    reveal.value = animate ? 0.5 : 1;
    if (animate) reveal.value = withTiming(1, { duration: 350 });
  }, [animate, countryCode, originCode, reveal]);
  useEffect(() => {
    const moving = animate && !preview && route;
    draw.value = moving ? 0 : 1;
    travel.value = 0;
    pulse.value = 0;
    if (moving) {
      draw.value = withTiming(1, {
        duration: 800,
        easing: Easing.out(Easing.cubic),
      });
      travel.value = withRepeat(
        withTiming(1, {
          duration: status === "connecting" ? 1650 : 3000,
          easing: Easing.linear,
        }),
        -1,
      );
    }
    if (animate && pinData && !preview) {
      pulse.value = withRepeat(
        withTiming(1, {
          duration: status === "connecting" ? 1200 : 2450,
          easing: Easing.out(Easing.quad),
        }),
        -1,
      );
    }
    return () => {
      cancelAnimation(draw);
      cancelAnimation(travel);
      cancelAnimation(pulse);
    };
  }, [
    animate,
    preview,
    status,
    route,
    pinData,
    originCode,
    draw,
    pulse,
    travel,
  ]);
  const landStyle = useAnimatedStyle(() => ({ opacity: reveal.value }));
  const lineProps = useAnimatedProps(() => ({
    strokeDashoffset: distance * (1 - draw.value),
  }));
  const lightStyle = useAnimatedStyle(() => {
    const point = atProgress(start, control, end, travel.value);
    return {
      opacity: Math.min(1, travel.value * 10, (1 - travel.value) * 10),
      transform: [{ translateX: point.x }, { translateY: point.y }],
    };
  });
  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.55 * (1 - pulse.value),
    transform: [{ scale: 0.45 + pulse.value * 1.25 }],
  }));

  const land = useMemo(
    () =>
      countries.map(({ key, name, d }) => {
        const selected = name === pinData?.name;
        return (
          <Path
            key={key}
            d={d}
            fillRule="evenodd"
            fill={
              name === from?.name && !selected
                ? isDark
                  ? "#455F77"
                  : "#9BBBD6"
                : selected
                  ? isDark
                    ? "#26796E"
                    : "#78D7C3"
                  : isDark
                    ? "#38474F"
                    : "#CCD8DF"
            }
            stroke={isDark ? "#151F25" : "#FFFFFF"}
            strokeWidth={0.4}
          />
        );
      }),
    [isDark, pinData, from],
  );

  const label = [
    currentLocation?.countryName,
    pinData && (selectedServer?.countryLong || countryCode),
  ]
    .filter(Boolean)
    .join(" to ");
  const marker = (point: typeof start, origin: boolean) => {
    const color = origin ? source : accent;
    const code = origin ? originCode : countryCode;
    const above =
      route &&
      Math.abs(start.x - end.x) < 94 &&
      (origin ? start.y <= end.y : end.y < start.y);
    return (
      <View style={[styles.anchor, { left: point.x - 54, top: point.y - 54 }]}>
        {!origin && !preview && animate && (
          <Animated.View
            style={[
              styles.ring,
              { borderColor: color, backgroundColor: color + "26" },
              ringStyle,
            ]}
          />
        )}
        <View
          style={[
            styles.pin,
            {
              borderColor: color,
              backgroundColor: colors.background,
              borderRadius: origin ? 4 : 10,
            },
          ]}
        >
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: origin ? 2 : 4,
              backgroundColor: color,
            }}
          />
        </View>
        <View
          style={[
            styles.badge,
            {
              top: above ? 3 : 72,
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
          ]}
        >
          <CountryFlag code={code} width={16} height={12} borderRadius={2} />
          <Text
            maxFontSizeMultiplier={1.3}
            numberOfLines={1}
            style={{
              fontSize: 12,
              fontWeight: "700",
              color: colors.foreground,
            }}
          >
            {origin
              ? "You"
              : route
                ? code
                : from && countryCode === originCode
                  ? "You / " + code
                  : code}
          </Text>
        </View>
      </View>
    );
  };
  return (
    <View
      style={{
        height: mapHeight,
        width: "100%",
        overflow: "hidden",
        backgroundColor: colors.background,
      }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`World map, ${status}. ${label || "Location unavailable"}`}
    >
      {width > 0 && (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, landStyle]}>
            <Svg width={width} height={mapHeight} viewBox={frame.viewBox}>
              <Defs>
                <G id="continents">{land}</G>
              </Defs>
              <Use href="#continents" />
              {frame.wrap !== 0 && <Use href="#continents" x={frame.wrap} />}
            </Svg>
          </Animated.View>
          <LinearGradient
            pointerEvents="none"
            colors={[
              colors.background,
              colors.background + "00",
              colors.background + "00",
              colors.background,
            ]}
            locations={[0, 0.19, 0.81, 1]}
            style={StyleSheet.absoluteFill}
          />
          {route && (
            <Svg
              width={width}
              height={mapHeight}
              style={StyleSheet.absoluteFill}
            >
              {preview ? (
                <Path
                  d={frame.path}
                  stroke={accent}
                  strokeWidth={2}
                  strokeDasharray={[4, 6]}
                  strokeLinecap="round"
                  fill="none"
                />
              ) : (
                <>
                  <Path
                    d={frame.path}
                    stroke={accent}
                    opacity={0.14}
                    strokeWidth={8}
                    fill="none"
                  />
                  <AnimatedPath
                    animatedProps={lineProps}
                    d={frame.path}
                    stroke={accent}
                    strokeWidth={2.5}
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray={[distance, distance]}
                  />
                </>
              )}
            </Svg>
          )}
          {route && animate && !preview && (
            <Animated.View
              style={[
                styles.light,
                { backgroundColor: accent + "55", borderColor: accent + "33" },
                lightStyle,
              ]}
            >
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: isDark ? "#FFFFFF" : accent,
                }}
              />
            </Animated.View>
          )}
          {from && (route || (!pinData && preview)) && marker(start, true)}
          {pinData && marker(end, false)}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: "absolute",
    width: 108,
    height: 108,
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
  },
  pin: {
    position: "absolute",
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
  },
  ring: {
    position: "absolute",
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1.5,
  },
  badge: {
    position: "absolute",
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    paddingHorizontal: 9,
    height: 30,
    borderRadius: 10,
    borderWidth: 1,
  },
  light: {
    position: "absolute",
    left: -9,
    top: -9,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
