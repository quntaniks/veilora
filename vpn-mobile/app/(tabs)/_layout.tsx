import { MaterialCommunityIcons as Icon } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Tabs } from "expo-router";
import React from "react";
import { View, Text, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useVPN } from "@/context/VPNContext";

const sections = [
  ["servers", "Locations", "shield-outline"],
  ["index", "Map", "map-outline"],
  ["connection", "Connect", "power"],
  ["blocker", "Blocker", "shield-off-outline"],
  ["settings", "Settings", "cog-outline"],
] as const;

export default function TabLayout() {
  const c = useColors();
  const { status } = useVPN();
  const { bottom } = useSafeAreaInsets();
  const { fontScale, width } = useWindowDimensions();
  return (
    <Tabs
      backBehavior="history"
      screenListeners={{
        tabPress: () => {
          void Haptics.selectionAsync();
        },
      }}
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarShowLabel: false,
        tabBarStyle: {
          backgroundColor: c.card,
          borderTopColor: c.border,
          height: 72 + bottom + Math.max(0, fontScale - 1) * 12,
          paddingBottom: bottom,
          elevation: 0,
        },
        tabBarIconStyle: { width: "100%", height: "100%" },
        tabBarItemStyle: { flexDirection: "column" },
      }}
    >
      {sections.map(([name, label, icon]) => {
        const center = name === "connection";
        const title = center && status !== "disconnected" ? "Session" : label;
        return (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title,
              tabBarAccessibilityLabel: title,
              tabBarIcon: ({ focused }) => {
                const ink = focused ? c.primary : c.mutedForeground;
                return (
                  <View style={s.item}>
                    <View
                      style={
                        center
                          ? [
                              s.center,
                              {
                                backgroundColor: c.primary,
                                borderColor: c.background,
                              },
                            ]
                          : s.icon
                      }
                    >
                      <Icon
                        name={icon}
                        size={center ? 26 : 22}
                        color={center ? c.primaryForeground : ink}
                      />
                    </View>
                    <Text
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.25}
                      style={{
                        color: focused || center ? c.foreground : ink,
                        fontSize: width < 365 ? 10 : 11,
                        fontWeight: focused ? "700" : "500",
                      }}
                    >
                      {title}
                    </Text>
                  </View>
                );
              },
            }}
          />
        );
      })}
    </Tabs>
  );
}
const s = StyleSheet.create({
  item: {
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    width: "100%",
  },
  icon: { height: 25, justifyContent: "center" },
  center: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 5,
    marginTop: -29,
  },
});
