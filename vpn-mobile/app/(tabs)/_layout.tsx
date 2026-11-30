import { Feather } from "@expo/vector-icons";
import { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { Tabs } from "expo-router";
import React from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";

const TAB_CONFIG: Record<
  string,
  { label: string; icon: keyof typeof Feather.glyphMap }
> = {
  index: { label: "VPN", icon: "shield" },
  servers: { label: "Servers", icon: "globe" },
  blocker: { label: "Blocker", icon: "slash" },
  settings: { label: "Settings", icon: "settings" },
};

function AppleHIGTabItem({
  route,
  isFocused,
  onPress,
  colors,
}: {
  route: { key: string; name: string };
  isFocused: boolean;
  onPress: () => void;
  colors: ReturnType<typeof useColors>;
}) {
  const config = TAB_CONFIG[route.name] || {
    label: route.name,
    icon: "circle",
  };

  const handlePress = () => {
    Haptics.selectionAsync();
    onPress();
  };

  const activeColor = colors.primary;
  const inactiveColor = colors.mutedForeground;

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="tab"
      accessibilityState={isFocused ? { selected: true } : {}}
      style={({ pressed }) => [
        styles.tabItem,
        { opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Feather
        name={config.icon}
        size={22}
        color={isFocused ? activeColor : inactiveColor}
        style={styles.tabIcon}
      />
      <Text
        style={[
          styles.tabLabel,
          {
            color: isFocused ? activeColor : inactiveColor,
            fontFamily: isFocused ? "Inter_600SemiBold" : "Inter_500Medium",
          },
        ]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.15}
      >
        {config.label}
      </Text>
    </Pressable>
  );
}

function AppleHIGTabBar({
  state,
  descriptors,
  navigation,
}: BottomTabBarProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";
  // Apple HIG standard 49pt bar height + bottom inset
  const bottomInset = isWeb ? 8 : Math.max(insets.bottom, 8);
  const totalBarHeight = 49 + bottomInset;

  return (
    <View
      style={[
        styles.tabBarContainer,
        {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          height: totalBarHeight,
          paddingBottom: bottomInset,
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const isFocused = state.index === index;

        const onPress = () => {
          const event = navigation.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });

          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };

        return (
          <AppleHIGTabItem
            key={route.key}
            route={route}
            isFocused={isFocused}
            onPress={onPress}
            colors={colors}
          />
        );
      })}
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <AppleHIGTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "VPN" }} />
      <Tabs.Screen name="servers" options={{ title: "Servers" }} />
      <Tabs.Screen name="blocker" options={{ title: "Blocker" }} />
      <Tabs.Screen name="settings" options={{ title: "Settings" }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBarContainer: {
    flexDirection: "row",
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
    elevation: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 2,
  },
  tabIcon: {
    marginBottom: 4,
  },
  tabLabel: {
    fontSize: 10,
    letterSpacing: 0.1,
  },
});
