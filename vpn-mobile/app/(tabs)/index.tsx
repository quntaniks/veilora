import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useRef } from "react";
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CountryFlag } from "@/components/CountryFlag";
import { VPNMap } from "@/components/VPNMap";
import { useVPN } from "@/context/VPNContext";
import { useColors } from "@/hooks/useColors";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function HomeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    status,
    stage,
    connectionError,
    tunnelInfo,
    exporting,
    selectedServer,
    connect,
    disconnect,
    exportProfile,
  } = useVPN();

  const buttonPressAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(buttonPressAnim, {
      toValue: 0.97,
      mass: 0.6,
      stiffness: 350,
      damping: 24,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(buttonPressAnim, {
      toValue: 1,
      mass: 0.6,
      stiffness: 350,
      damping: 24,
      useNativeDriver: true,
    }).start();
  };

  const handleToggle = () => {
    if (status === "disconnected") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      void connect();
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      void disconnect();
    }
  };

  const isConnected = status === "connected";
  const isConnecting = status === "connecting";

  const statusColor = isConnected
    ? colors.connected
    : isConnecting
    ? colors.connecting
    : colors.destructive;

  const topInset = Platform.OS === "web" ? 20 : insets.top;
  const bottomInset = Platform.OS === "web" ? 28 : insets.bottom;

  const countryTitle = selectedServer
    ? selectedServer.countryLong
    : "Select a country";
  const serverCode = selectedServer
    ? selectedServer.hostName
      ? selectedServer.hostName.split(".")[0].toUpperCase()
      : selectedServer.ip
    : "No server selected";

  const subLabelText = isConnected
    ? "Traffic routed through OpenVPN tunnel"
    : isConnecting
    ? stage || "Negotiating tunnel..."
    : "Tap Connect to start the built-in OpenVPN tunnel";

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={{
        paddingTop: topInset + 8,
        paddingBottom: bottomInset + 88,
      }}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topStatusContainer}>
        <View
          style={[
            styles.statusPill,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
          ]}
        >
          <Feather
            name={isConnected || isConnecting ? "lock" : "unlock"}
            size={15}
            color={statusColor}
            style={styles.statusIcon}
          />
          <Text style={[styles.statusText, { color: statusColor }]}>
            {isConnected
              ? "Protected"
              : isConnecting
              ? "Connecting..."
              : "Not Protected"}
          </Text>
        </View>
      </View>

      <VPNMap selectedServer={selectedServer} status={status} />

      <View style={styles.labelSection}>
        <Text style={[styles.subLabel, { color: colors.mutedForeground }]}>
          {subLabelText}
        </Text>
      </View>

      {connectionError && (
        <View style={[styles.errorBanner, { backgroundColor: colors.destructive + "18", borderColor: colors.destructive + "33" }]}>
          <Feather name="alert-circle" size={16} color={colors.destructive} />
          <Text style={[styles.errorText, { color: colors.destructive }]}>
            {connectionError}
          </Text>
        </View>
      )}

      {/* Apple HIG Inset Grouped Action Card */}
      <View
        style={[
          styles.mainCard,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            router.push("/servers");
          }}
          disabled={isConnecting || isConnected}
          style={({ pressed }) => [
            styles.serverRow,
            { opacity: pressed || isConnecting || isConnected ? 0.65 : 1 },
          ]}
        >
          <View style={styles.serverRowLeft}>
            <CountryFlag
              code={selectedServer?.countryShort ?? "US"}
              width={32}
              height={22}
              borderRadius={4}
            />
            <View style={styles.serverTextColumn}>
              <Text
                style={[styles.serverCountryText, { color: colors.foreground }]}
                numberOfLines={1}
              >
                {countryTitle}
              </Text>
              <Text
                style={[styles.serverCodeText, { color: colors.mutedForeground }]}
                numberOfLines={1}
              >
                {serverCode}
              </Text>
            </View>
          </View>
          <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
        </Pressable>

        <View style={[styles.cardDivider, { backgroundColor: colors.border }]} />

        <Animated.View style={{ transform: [{ scale: buttonPressAnim }] }}>
          <Pressable
            onPress={handleToggle}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            disabled={!selectedServer && status === "disconnected"}
            style={[
              styles.primaryButton,
              {
                backgroundColor: isConnected
                  ? colors.secondary
                  : isConnecting
                  ? colors.secondary
                  : colors.primary,
              },
            ]}
          >
            <Text
              style={[
                styles.primaryButtonText,
                {
                  color: isConnected
                    ? colors.destructive
                    : isConnecting
                    ? colors.foreground
                    : colors.primaryForeground,
                },
              ]}
            >
              {isConnected ? "Disconnect" : isConnecting ? "Cancel" : "Connect"}
            </Text>
          </Pressable>
        </Animated.View>

        <View style={styles.secondaryActionsRow}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              router.push("/servers");
            }}
            disabled={isConnecting || isConnected}
            style={({ pressed }) => [
              styles.secondaryButton,
              styles.secondaryHalf,
              {
                backgroundColor: colors.secondary,
                opacity: pressed || isConnecting || isConnected ? 0.65 : 1,
              },
            ]}
          >
            <Text
              style={[styles.secondaryButtonText, { color: colors.foreground }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              Change server
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              void exportProfile();
            }}
            disabled={exporting || !selectedServer}
            style={({ pressed }) => [
              styles.secondaryButton,
              styles.secondaryHalf,
              {
                backgroundColor: colors.secondary,
                opacity: pressed || exporting || !selectedServer ? 0.65 : 1,
              },
            ]}
          >
            <Text
              style={[styles.secondaryButtonText, { color: colors.foreground }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {exporting ? "Sharing..." : "Share VPN profile"}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Apple HIG Inset Grouped Telemetry Card */}
      {isConnected ? (
        <View
          style={[
            styles.telemetryCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.telemetryItem}>
            <Text style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
              Tunnel IP
            </Text>
            <Text style={[styles.telemetryValue, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit>
              {tunnelInfo.localIp ?? "--"}
            </Text>
          </View>
          <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />
          <View style={styles.telemetryItem}>
            <Text style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
              DNS
            </Text>
            <Text style={[styles.telemetryValue, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit>
              {tunnelInfo.dnsServers[0] ?? "--"}
            </Text>
          </View>
          <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />
          <View style={styles.telemetryItem}>
            <Text style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
              Traffic
            </Text>
            <Text style={[styles.telemetryValue, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit>
              {formatBytes(tunnelInfo.bytesIn + tunnelInfo.bytesOut)}
            </Text>
          </View>
        </View>
      ) : (
        selectedServer && (
          <View
            style={[
              styles.telemetryCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.telemetryItem}>
              <Text style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
                Ping
              </Text>
              <Text style={[styles.telemetryValue, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit>
                {selectedServer.ping} ms
              </Text>
            </View>
            <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />
            <View style={styles.telemetryItem}>
              <Text style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
                Speed
              </Text>
              <Text style={[styles.telemetryValue, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit>
                {selectedServer.speedMbps} Mbps
              </Text>
            </View>
            <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />
            <View style={styles.telemetryItem}>
              <Text style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
                Sessions
              </Text>
              <Text style={[styles.telemetryValue, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit>
                {selectedServer.sessions}
              </Text>
            </View>
          </View>
        )
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topStatusContainer: {
    alignItems: "center",
    marginBottom: 4,
    paddingHorizontal: 16,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statusIcon: {
    marginRight: 6,
  },
  statusText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: -0.2,
  },
  labelSection: {
    paddingHorizontal: 16,
    marginTop: 4,
    marginBottom: 8,
  },
  subLabel: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    letterSpacing: -0.08,
  },
  errorBanner: {
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  mainCard: {
    marginHorizontal: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
  },
  serverRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 2,
    minHeight: 44,
  },
  serverRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  serverTextColumn: {
    gap: 2,
  },
  serverCountryText: {
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: -0.32,
  },
  serverCodeText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    letterSpacing: -0.08,
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    width: "100%",
  },
  primaryButton: {
    height: 50,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: -0.2,
  },
  secondaryActionsRow: {
    flexDirection: "row",
    gap: 10,
  },
  secondaryHalf: {
    flex: 1,
  },
  secondaryButton: {
    height: 44,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  secondaryButtonText: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: -0.1,
  },
  telemetryCard: {
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  telemetryItem: {
    alignItems: "center",
    flex: 1,
    paddingHorizontal: 4,
  },
  telemetryLabel: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  telemetryValue: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    fontVariant: ["tabular-nums"],
    letterSpacing: -0.2,
  },
  verticalDivider: {
    width: StyleSheet.hairlineWidth,
    height: 24,
  },
});
