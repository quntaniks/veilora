import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useBlocker } from "@/context/BlockerContext";
import { useColors } from "@/hooks/useColors";

export default function BlockerScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { probeResult, probing, openDnsSettings, testProtection, dnsHost } = useBlocker();

  const topInset = Platform.OS === "web" ? 32 : insets.top;
  const bottomInset = Platform.OS === "web" ? 32 : insets.bottom;

  const statusColor =
    probeResult === "blocked"
      ? colors.connected
      : probeResult === "reachable"
      ? colors.destructive
      : colors.mutedForeground;

  const statusLabel =
    probeResult === "blocked"
      ? "Test ad domain blocked"
      : probeResult === "reachable"
      ? "Test ad domain reachable (not blocked)"
      : "Not verified yet";

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={{
        paddingTop: topInset + 16,
        paddingBottom: bottomInset + 84,
      }}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerArea}>
        <Text style={[styles.largeTitle, { color: colors.foreground }]}>DNS Shield</Text>
        <Text style={[styles.subheadline, { color: colors.mutedForeground }]}>
          Android Private DNS configuration and live verification
        </Text>
      </View>

      <View style={[styles.masterCard, { backgroundColor: colors.card }]}>
        <View style={styles.headerRow}>
          <View style={styles.titleRow}>
            <Feather name="shield" size={18} color={colors.primary} />
            <Text style={[styles.rowTitle, { color: colors.foreground }]}>
              Private DNS Provider
            </Text>
          </View>
          <Text style={[styles.dnsHostText, { color: colors.mutedForeground }]}>
            {dnsHost}
          </Text>
        </View>

        <Text style={[styles.rowSubtitle, { color: colors.mutedForeground, marginBottom: 14 }]}>
          Android enforces system-wide encrypted DNS filtering through Private DNS in network settings. Configure {dnsHost} there, or enable a filtering resolver under VPN Settings → Custom Tunnel DNS.
        </Text>

        <View style={[styles.probeBox, { backgroundColor: colors.secondary }]}>
          <Feather
            name={
              probeResult === "blocked"
                ? "check-circle"
                : probeResult === "reachable"
                ? "alert-triangle"
                : "help-circle"
            }
            size={16}
            color={statusColor}
          />
          <Text style={[styles.probeText, { color: statusColor }]}>
            {probing ? "Testing connection to ad domain..." : statusLabel}
          </Text>
        </View>

        <View style={styles.buttonRow}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              void openDnsSettings();
            }}
            style={({ pressed }) => [
              styles.actionButton,
              { backgroundColor: colors.primary, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Text style={{ color: colors.primaryForeground, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>
              Configure DNS
            </Text>
          </Pressable>
          <Pressable
            onPress={async () => {
              Haptics.selectionAsync();
              const blocked = await testProtection();
              Haptics.notificationAsync(
                blocked ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning
              );
            }}
            disabled={probing}
            style={({ pressed }) => [
              styles.actionButton,
              { backgroundColor: colors.secondary, opacity: pressed || probing ? 0.7 : 1 },
            ]}
          >
            <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>
              {probing ? "Testing..." : "Test Shield"}
            </Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerArea: {
    paddingHorizontal: 20,
    marginBottom: 20,
  },
  largeTitle: {
    fontSize: 34,
    fontFamily: "Inter_700Bold",
    letterSpacing: -0.41,
    lineHeight: 41,
  },
  subheadline: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    marginTop: 4,
    letterSpacing: -0.24,
  },
  masterCard: {
    marginHorizontal: 16,
    borderRadius: 18,
    padding: 16,
    marginBottom: 28,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  dnsHostText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  rowTitle: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: -0.32,
  },
  rowSubtitle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 18,
    letterSpacing: -0.08,
  },
  probeBox: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
  },
  probeText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    flex: 1,
  },
  buttonRow: {
    flexDirection: "row",
    gap: 8,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
  },
});
