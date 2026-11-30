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

function TabItem({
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
      accessibilityLabel={`${config.label}, tab`}
      accessibilityState={isFocused ? { selected: true } : {}}
      style={({ pressed }) => [
        styles.tabItem,
        { opacity: pressed ? 0.7 : 1 },
      ]}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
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
      >
        {config.label}
      </Text>
    </Pressable>
  );
}

function CustomTabBar({
  state,
  navigation,
}: BottomTabBarProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";
  const bottomInset = isWeb ? 8 : Math.max(insets.bottom, 8);

  return (
    <View
      style={[
        styles.tabBarContainer,
        {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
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
          <TabItem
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
      tabBar={(props) => <CustomTabBar {...props} />}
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
    minHeight: 54,
    paddingTop: 6,
    elevation: 8,
  },
  tabItem: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  tabIcon: {
    marginBottom: 2,
  },
  tabLabel: {
    fontSize: 11,
    letterSpacing: 0.1,
  },
});
