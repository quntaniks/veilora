import { MaterialCommunityIcons } from "@expo/vector-icons";
import { CommonActions } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import { Tabs } from "expo-router";
import React from "react";
import { StyleSheet } from "react-native";
import { BottomNavigation } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";

const TAB_ICONS: Record<
  string,
  {
    active: keyof typeof MaterialCommunityIcons.glyphMap;
    inactive: keyof typeof MaterialCommunityIcons.glyphMap;
  }
> = {
  index: { active: "shield-check", inactive: "shield-outline" },
  servers: { active: "earth", inactive: "earth" },
  blocker: { active: "cancel", inactive: "cancel" },
  settings: { active: "cog", inactive: "cog-outline" },
};

export default function TabLayout() {
  const colors = useColors();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
      }}
      tabBar={({ navigation, state, descriptors }) => (
        <BottomNavigation.Bar
          navigationState={state}
          safeAreaInsets={{ bottom: insets.bottom }}
          shifting={false}
          compact={false}
          activeColor={colors.primary}
          inactiveColor={colors.mutedForeground}
          activeIndicatorStyle={{ backgroundColor: colors.badgeBg }}
          style={[
            styles.navBar,
            {
              backgroundColor: colors.card,
              borderTopColor: colors.border,
            },
          ]}
          onTabPress={({ route, preventDefault }) => {
            Haptics.selectionAsync();
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (event.defaultPrevented) {
              preventDefault();
            } else {
              navigation.dispatch({
                ...CommonActions.navigate(route.name, route.params),
                target: state.key,
              });
            }
          }}
          renderIcon={({ route, focused, color }) => {
            const pair = TAB_ICONS[route.name] ?? {
              active: "circle",
              inactive: "circle-outline",
            };
            return (
              <MaterialCommunityIcons
                name={focused ? pair.active : pair.inactive}
                size={23}
                color={color}
              />
            );
          }}
          getLabelText={({ route }) => {
            const { options } = descriptors[route.key];
            return options.title ?? route.name;
          }}
        />
      )}
    >
      <Tabs.Screen name="index" options={{ title: "VPN" }} />
      <Tabs.Screen name="servers" options={{ title: "Servers" }} />
      <Tabs.Screen name="blocker" options={{ title: "Blocker" }} />
      <Tabs.Screen name="settings" options={{ title: "Settings" }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  navBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    elevation: 8,
  },
});
