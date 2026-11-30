import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  BackHandler,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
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
  const { width: windowWidth } = useWindowDimensions();
  const {
    status,
    readableStage,
    connectionError,
    recoveryAction,
    tunnelInfo,
    selectedServer,
    activeServer,
    connect,
    disconnect,
    switchServer,
    exportProfile,
    exporting,
    dismissError,
  } = useVPN();

  const [menuVisible, setMenuVisible] = useState(false);
  const buttonPressAnim = useRef(new Animated.Value(1)).current;

  // Handle hardware Android Back to close modals first
  useEffect(() => {
    const onBackPress = () => {
      if (menuVisible) {
        setMenuVisible(false);
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener("hardwareBackPress", onBackPress);
    return () => sub.remove();
  }, [menuVisible]);

  const handlePressIn = () => {
    Animated.spring(buttonPressAnim, {
      toValue: 0.97,
      mass: 0.5,
      stiffness: 400,
      damping: 25,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(buttonPressAnim, {
      toValue: 1,
      mass: 0.5,
      stiffness: 400,
      damping: 25,
      useNativeDriver: true,
    }).start();
  };

  const handleMainAction = () => {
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
    : colors.disconnected;

  const topInset = Platform.OS === "web" ? 20 : insets.top;
  const bottomInset = Platform.OS === "web" ? 28 : insets.bottom;

  // Check if selected server is different from active tunnel
  const hasServerMismatch =
    isConnected &&
    activeServer &&
    selectedServer &&
    activeServer.id !== selectedServer.id;

  const displayedCountry = selectedServer?.countryLong ?? "Select a country";
  const displayedServerCode = selectedServer
    ? selectedServer.hostName
      ? selectedServer.hostName.split(".")[0].toUpperCase()
      : selectedServer.ip
    : "No server selected";

  const subLabelText = isConnected
    ? `Secure tunnel active${activeServer?.countryLong ? ` via ${activeServer.countryLong}` : ""}`
    : isConnecting
    ? readableStage || "Negotiating secure tunnel..."
    : "Tap Connect to start your protected session";

  const isTablet = windowWidth >= 600;
  const contentWidthStyle = isTablet ? { maxWidth: 540, alignSelf: "center" as const, width: "100%" as const } : {};

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.scrollContent,
        contentWidthStyle,
        {
          paddingTop: topInset + 12,
          paddingBottom: bottomInset + 80,
        },
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {/* 1. STATUS HEADER: Answers 'Am I connected?' */}
      <View style={styles.headerRow}>
        <View style={styles.brandTitleGroup}>
          <Text style={[styles.brandTitle, { color: colors.foreground }]}>Veilora</Text>
          <Text style={[styles.statusSubtitle, { color: colors.mutedForeground }]}>
            {subLabelText}
          </Text>
        </View>

        <View
          style={[
            styles.statusBadge,
            {
              backgroundColor: isConnected
                ? colors.connected + "15"
                : isConnecting
                ? colors.connecting + "18"
                : colors.destructive + "12",
              borderColor: statusColor + "40",
            },
          ]}
          accessible={true}
          accessibilityRole="text"
          accessibilityLabel={`Connection status: ${
            isConnected ? "Connected, protected" : isConnecting ? "Connecting" : "Not connected"
          }`}
        >
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <Text style={[styles.statusBadgeText, { color: statusColor }]}>
            {isConnected ? "Connected" : isConnecting ? "Connecting" : "Not Protected"}
          </Text>
        </View>
      </View>

      {/* Recovery / Error Banner */}
      {connectionError && (
        <View
          style={[
            styles.errorBanner,
            { backgroundColor: colors.destructive + "15", borderColor: colors.destructive + "40" },
          ]}
          accessible={true}
          accessibilityRole="alert"
        >
          <Feather name="alert-circle" size={18} color={colors.destructive} />
          <View style={styles.errorTextGroup}>
            <Text style={[styles.errorText, { color: colors.foreground }]}>
              {connectionError}
            </Text>
            {recoveryAction && (
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  recoveryAction.action();
                }}
                style={[styles.recoveryButton, { backgroundColor: colors.destructive }]}
                accessibilityRole="button"
                accessibilityLabel={recoveryAction.label}
              >
                <Text style={styles.recoveryButtonText}>{recoveryAction.label}</Text>
              </Pressable>
            )}
          </View>
          <Pressable onPress={dismissError} hitSlop={12} accessibilityLabel="Dismiss error">
            <Feather name="x" size={16} color={colors.mutedForeground} />
          </Pressable>
        </View>
      )}

      {/* Server Mismatch Alert (Connected to Server A, but Server B picked) */}
      {hasServerMismatch && (
        <View
          style={[
            styles.mismatchBanner,
            { backgroundColor: colors.primary + "12", borderColor: colors.primary + "30" },
          ]}
        >
          <Feather name="info" size={16} color={colors.primary} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.mismatchText, { color: colors.foreground }]}>
              Active: {activeServer?.countryLong ?? "Active Tunnel"}
            </Text>
            <Text style={[styles.mismatchSubtext, { color: colors.mutedForeground }]}>
              Selected for next tunnel: {selectedServer?.countryLong}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              if (selectedServer) {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                void switchServer(selectedServer);
              }
            }}
            style={[styles.switchButton, { backgroundColor: colors.primary }]}
            accessibilityRole="button"
            accessibilityLabel={`Switch tunnel to ${selectedServer?.countryLong}`}
          >
            <Text style={styles.switchButtonText}>Switch</Text>
          </Pressable>
        </View>
      )}

      {/* DYNAMIC COUNTRY QUICK TOGGLE ROW (Fetched dynamically from provider) */}

      {/* 2. SERVER CARD: Answers 'Which server am I using?' */}
      <View
        style={[
          styles.serverCard,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            router.push({ pathname: "/servers", params: { returnTo: "vpn" } });
          }}
          disabled={isConnecting}
          style={({ pressed }) => [
            styles.serverCardTouch,
            { opacity: pressed ? 0.7 : 1 },
          ]}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={`Selected server: ${displayedCountry}, ${displayedServerCode}. Tap to choose a server.`}
          accessibilityHint="Opens Servers"
        >
          <View style={styles.serverCardLeft}>
            <CountryFlag
              code={selectedServer?.countryShort ?? "US"}
              width={34}
              height={24}
              borderRadius={4}
            />
            <View style={styles.serverInfoColumn}>
              <Text
                style={[styles.serverCountryTitle, { color: colors.foreground }]}
                numberOfLines={1}
              >
                {displayedCountry}
              </Text>
              <Text
                style={[styles.serverSubtitle, { color: colors.mutedForeground }]}
                numberOfLines={1}
              >
                {displayedServerCode}
                {selectedServer ? ` · ${selectedServer.ping} ms` : ""}
              </Text>
            </View>
          </View>

          <View style={styles.serverCardRight}>
            <View style={[styles.changeChip, { backgroundColor: colors.secondary }]}>
              <Text style={[styles.changeChipText, { color: colors.foreground }]}>Change server</Text>
              <Feather name="chevron-down" size={14} color={colors.mutedForeground} />
            </View>
          </View>
        </Pressable>

        {/* Overflow Menu Button */}
        <Pressable
          onPress={() => setMenuVisible(true)}
          style={({ pressed }) => [
            styles.overflowButton,
            { opacity: pressed ? 0.6 : 1 },
          ]}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Server options menu"
        >
          <Feather name="more-horizontal" size={20} color={colors.mutedForeground} />
        </Pressable>
      </View>

      {/* 3. PRIMARY ACTION: Answers 'What do I tap next?' */}
      <Animated.View style={{ transform: [{ scale: buttonPressAnim }] }}>
        <Pressable
          onPress={handleMainAction}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          disabled={!selectedServer && status === "disconnected"}
          style={[
            styles.mainButton,
            {
              backgroundColor: isConnected
                ? colors.secondary
                : isConnecting
                ? colors.secondary
                : colors.primary,
              borderColor: isConnected ? colors.border : "transparent",
            },
          ]}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={
            isConnected
              ? "Disconnect VPN"
              : isConnecting
              ? "Cancel connecting"
              : `Connect to ${displayedCountry}`
          }
        >
          <Feather
            name={isConnected ? "power" : isConnecting ? "x" : "shield"}
            size={18}
            color={
              isConnected
                ? colors.destructive
                : isConnecting
                ? colors.foreground
                : colors.primaryForeground
            }
            style={{ marginRight: 8 }}
          />
          <Text
            style={[
              styles.mainButtonText,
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

      {/* 4. EXPANSIVE RESPONSIVE MAP */}
      <View style={styles.mapSection}>
        <VPNMap selectedServer={selectedServer} status={status} />
      </View>

      {/* 5. TELEMETRY / STATS CARD */}
      {isConnected ? (
        <View
          style={[
            styles.telemetryCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
          accessible={true}
          accessibilityLabel={`Connected tunnel telemetry: IP ${tunnelInfo.localIp ?? "allocating"}, DNS ${
            tunnelInfo.dnsServers[0] ?? "default"
          }, Total traffic ${formatBytes(tunnelInfo.bytesIn + tunnelInfo.bytesOut)}`}
        >
          <View style={styles.telemetryCol}>
            <Text style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
              Tunnel IP
            </Text>
            <Text style={[styles.telemetryVal, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit>
              {tunnelInfo.localIp ?? "Allocating..."}
            </Text>
          </View>
          <View style={[styles.telemetryDivider, { backgroundColor: colors.border }]} />
          <View style={styles.telemetryCol}>
            <Text style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
              DNS
            </Text>
            <Text style={[styles.telemetryVal, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit>
              {tunnelInfo.dnsServers[0] ?? "System"}
            </Text>
          </View>
          <View style={[styles.telemetryDivider, { backgroundColor: colors.border }]} />
          <View style={styles.telemetryCol}>
            <Text style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
              Traffic
            </Text>
            <Text style={[styles.telemetryVal, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit>
              {formatBytes(tunnelInfo.bytesIn + tunnelInfo.bytesOut)}
            </Text>
          </View>
        </View>
      ) : (
        selectedServer && (
          <View
            style={[
              styles.telemetryCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            accessible={true}
            accessibilityLabel={`Server performance: Ping ${selectedServer.ping} milliseconds, Speed ${selectedServer.speedMbps} megabits per second`}
          >
            <View style={styles.telemetryCol}>
              <Text style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
                Ping
              </Text>
              <Text style={[styles.telemetryVal, { color: colors.foreground }]} numberOfLines={1}>
                {selectedServer.ping} ms
              </Text>
            </View>
            <View style={[styles.telemetryDivider, { backgroundColor: colors.border }]} />
            <View style={styles.telemetryCol}>
              <Text style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
                Speed
              </Text>
              <Text style={[styles.telemetryVal, { color: colors.foreground }]} numberOfLines={1}>
                {selectedServer.speedMbps} Mbps
              </Text>
            </View>
            <View style={[styles.telemetryDivider, { backgroundColor: colors.border }]} />
            <View style={styles.telemetryCol}>
              <Text style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
                Sessions
              </Text>
              <Text style={[styles.telemetryVal, { color: colors.foreground }]} numberOfLines={1}>
                {selectedServer.sessions}
              </Text>
            </View>
          </View>
        )
      )}

      {/* Overflow Options Modal */}
      <Modal
        visible={menuVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setMenuVisible(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setMenuVisible(false)}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Server Options
            </Text>
            <Text style={[styles.modalSubtitle, { color: colors.mutedForeground }]}>
              {displayedCountry} ({displayedServerCode})
            </Text>

            <View style={[styles.modalDivider, { backgroundColor: colors.border }]} />

            <Pressable
              onPress={() => {
                setMenuVisible(false);
                void exportProfile();
              }}
              style={({ pressed }) => [
                styles.modalRow,
                { opacity: pressed ? 0.65 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Share OpenVPN profile"
            >
              <Feather name="share-2" size={18} color={colors.primary} />
              <Text style={[styles.modalRowText, { color: colors.foreground }]}>
                {exporting ? "Sharing profile..." : "Share VPN profile (.ovpn)"}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setMenuVisible(false);
                router.push({ pathname: "/servers", params: { returnTo: "vpn" } });
              }}
              style={({ pressed }) => [
                styles.modalRow,
                { opacity: pressed ? 0.65 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Browse all servers"
            >
              <Feather name="list" size={18} color={colors.primary} />
              <Text style={[styles.modalRowText, { color: colors.foreground }]}>
                Browse all servers
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setMenuVisible(false)}
              style={[styles.modalCancelButton, { backgroundColor: colors.secondary }]}
              accessibilityRole="button"
              accessibilityLabel="Close options"
            >
              <Text style={[styles.modalCancelText, { color: colors.foreground }]}>
                Close
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  brandTitleGroup: {
    flex: 1,
    marginRight: 10,
  },
  brandTitle: {
    fontSize: 28,
    fontFamily: "Inter_700Bold",
    letterSpacing: -0.5,
    lineHeight: 34,
  },
  statusSubtitle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    marginTop: 2,
    letterSpacing: -0.1,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 6,
  },
  statusBadgeText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: -0.2,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
    gap: 10,
  },
  errorTextGroup: {
    flex: 1,
    gap: 6,
  },
  errorText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    lineHeight: 18,
  },
  recoveryButton: {
    alignSelf: "flex-start",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginTop: 4,
  },
  recoveryButtonText: {
    color: "#ffffff",
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  mismatchBanner: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
    gap: 10,
  },
  mismatchText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  mismatchSubtext: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  switchButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  switchButtonText: {
    color: "#ffffff",
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  serverCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
  },
  serverCardTouch: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 6,
    minHeight: 56,
  },
  serverCardLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  serverInfoColumn: {
    flex: 1,
    gap: 2,
  },
  serverCountryTitle: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: -0.2,
  },
  serverSubtitle: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    letterSpacing: -0.1,
  },
  serverCardRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  changeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 8,
  },
  changeChipText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  overflowButton: {
    paddingHorizontal: 12,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    minWidth: 48,
  },
  mainButton: {
    height: 50,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  mainButtonText: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: -0.2,
  },
  mapSection: {
    marginBottom: 10,
    width: "100%",
  },
  telemetryCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  telemetryCol: {
    flex: 1,
    alignItems: "center",
  },
  telemetryLabel: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  telemetryVal: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    fontVariant: ["tabular-nums"],
    letterSpacing: -0.2,
  },
  telemetryDivider: {
    width: StyleSheet.hairlineWidth,
    height: 22,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
    padding: 16,
  },
  modalCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
  },
  modalTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  modalSubtitle: { fontSize: 13, fontFamily: "Inter_400Regular" },
  modalDivider: {
    height: StyleSheet.hairlineWidth,
    width: "100%",
  },
  modalRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    minHeight: 48,
  },
  modalRowText: {
    fontSize: 15,
    fontFamily: "Inter_500Medium",
  },
  modalCancelButton: {
    height: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  modalCancelText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
});
