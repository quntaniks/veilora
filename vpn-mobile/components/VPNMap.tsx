import React, { useMemo, useState } from "react";
import { LayoutChangeEvent, StyleSheet, View, useWindowDimensions } from "react-native";
import { SvgXml } from "react-native-svg";

import {
  COUNTRY_PIN_COORDS,
  PROTON_WORLD_SVG_RAW,
} from "@/constants/worldSvg";
import { VPNServer } from "@/context/VPNContext";
import { useColors } from "@/hooks/useColors";

interface VPNMapProps {
  selectedServer: VPNServer | null;
  status: "disconnected" | "connecting" | "connected";
}

export function VPNMap({ selectedServer, status }: VPNMapProps) {
  const colors = useColors();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState<number>(0);

  const isLandscape = windowWidth > windowHeight;
  const targetWidth = containerWidth > 0 ? containerWidth : Math.min(windowWidth - 32, 540);

  // Responsive height calculation:
  // On standard modern Android phones (~800-950dp height), give the map a generous,
  // expansive visual role (220-260dp) so the world map and radar beacon are prominently visible.
  // On compact 640dp phones, scale down to 145-155dp so the layout remains clean.
  const mapHeight = isLandscape
    ? 120
    : windowHeight <= 660
    ? 150
    : Math.min(Math.max(Math.round(windowHeight * 0.28), 210), 260);

  const countryCode = (selectedServer?.countryShort ?? "US").toUpperCase();
  const pinData = COUNTRY_PIN_COORDS[countryCode] ?? COUNTRY_PIN_COORDS.US;

  const beaconColor =
    status === "connected"
      ? colors.connected
      : status === "connecting"
      ? colors.connecting
      : colors.disconnected;

  const onLayout = (e: LayoutChangeEvent) => {
    const { width } = e.nativeEvent.layout;
    if (width > 0 && Math.abs(width - containerWidth) > 2) {
      setContainerWidth(width);
    }
  };

  const mapSvg = useMemo(() => {
    const pinX = pinData?.x ?? 274.1;
    const pinY = pinData?.y ?? 195.6;
    const targetCountryName = pinData?.name ?? "UnitedStatesofAmerica";

    // Viewport dimensions in SVG coordinates matching container aspect ratio
    const viewH = Math.round(Math.max(mapHeight, 1) * 1.35);
    const aspect = Math.max(targetWidth, 1) / Math.max(mapHeight, 1);
    const viewW = Math.round(viewH * aspect);
    const viewBoxX = Math.round(pinX - viewW / 2);
    const viewBoxY = Math.round(pinY - viewH / 2);
    const viewBox = `${viewBoxX} ${viewBoxY} ${viewW} ${viewH}`;

    // Base colors: landmasses in dark slate, borders in subtle charcoal
    let svg = PROTON_WORLD_SVG_RAW.replace(
      /fill="#3F3B4C"/g,
      'fill="#1b1c2b" stroke="#13141f" stroke-width="0.6"'
    );

    // Highlight the active country
    if (targetCountryName) {
      const countryRegex = new RegExp(
        `(<g id="${targetCountryName}"[^>]*>)([\\s\\S]*?)(<\\/g>)`
      );
      svg = svg.replace(countryRegex, (_, open, body, close) => {
        const highlightedBody = body.replace(
          /fill="#1b1c2b"/g,
          'fill="#2e3046" stroke="#181a29" stroke-width="0.8"'
        );
        return `${open}${highlightedBody}${close}`;
      });
    }

    svg = svg.replace(
      /<svg[^>]*>/,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${targetWidth}" height="${mapHeight}">`
    );

    // Glowing radar beacon with prominent glow radius
    const beaconDefs = `
      <defs>
        <radialGradient id="beaconGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${beaconColor}" stop-opacity="0.45" />
          <stop offset="45%" stop-color="${beaconColor}" stop-opacity="0.18" />
          <stop offset="100%" stop-color="${beaconColor}" stop-opacity="0" />
        </radialGradient>
      </defs>
    `;

    const beaconElements = `
      ${beaconDefs}
      <g id="radarBeacon">
        <circle cx="${pinX}" cy="${pinY}" r="42" fill="url(#beaconGlow)" />
        <circle cx="${pinX}" cy="${pinY}" r="22" fill="#141525" />
        <circle cx="${pinX}" cy="${pinY}" r="11" fill="transparent" stroke="#ffffff" stroke-width="2.5" />
        <circle cx="${pinX}" cy="${pinY}" r="5.5" fill="${beaconColor}" />
      </g>
    `;

    svg = svg.replace("</svg>", `${beaconElements}</svg>`);

    return svg;
  }, [pinData, beaconColor, targetWidth, mapHeight]);

  return (
    <View
      onLayout={onLayout}
      style={[
        styles.container,
        {
          height: mapHeight,
          backgroundColor: colors.card,
          borderColor: colors.border,
        },
      ]}
      accessible={true}
      accessibilityRole="image"
      accessibilityLabel={`World map showing server location in ${selectedServer?.countryLong ?? "United States"}`}
    >
      <SvgXml xml={mapSvg} width={targetWidth} height={mapHeight} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
});
