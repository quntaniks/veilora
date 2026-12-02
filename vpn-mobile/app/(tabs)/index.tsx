import { MaterialCommunityIcons } from "@expo/vector-icons";
import { BottomSheetBackdrop, BottomSheetModal, BottomSheetView } from "@gorhom/bottom-sheet";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef } from "react";
import { BackHandler, ScrollView, StyleSheet, View } from "react-native";
import {
  ActivityIndicator,
  Button,
  Card,
  Divider,
  IconButton,
  List,
  Surface,
  Text,
} from "react-native-paper";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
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

function TelemetryPingValue({
  ping,
  colors,
}: {
  ping: number;
  colors: ReturnType<typeof useColors>;
}) {
  const reducedMotion = useReducedMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (ping !== 0 || reducedMotion) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(
      withSequence(
        withTiming(0.35, { duration: 550 }),
        withTiming(1, { duration: 550 })
      ),
      -1,
      false
    );
  }, [ping, reducedMotion, pulse]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  const pingColor =
    ping <= 0
      ? colors.mutedForeground
      : ping < 80
      ? colors.connected
      : ping < 180
      ? colors.connecting
      : colors.disconnected;

  return (
    <Animated.View style={animStyle}>
      <Text variant="titleSmall" style={[styles.telemetryValue, { color: pingColor }]}>
        {ping > 0 ? `${ping} ms` : ping < 0 ? "—" : "…"}
      </Text>
    </Animated.View>
  );
}

export default function HomeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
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

  const menuSheetRef = useRef<BottomSheetModal>(null);
  const reducedMotion = useReducedMotion();
  const prevStatusRef = useRef(status);
  const pillScale = useSharedValue(1);

  const pillAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pillScale.value }],
  }));

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;

    if (!reducedMotion && prev !== status) {
      pillScale.value = withSequence(
        withSpring(1.05, { damping: 14, stiffness: 360 }),
        withSpring(1, { damping: 18, stiffness: 280 })
      );
    }

    if (prev !== "connected" && status === "connected") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else if (connectionError) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  }, [status, connectionError, reducedMotion, pillScale]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => false);
    return () => sub.remove();
  }, []);

  const handleMainAction = () => {
    if (status === "disconnected") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      void connect();
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      void disconnect();
    }
  };

  const renderBackdrop = useCallback(
    (props: any) => (
      <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} pressBehavior="close" />
    ),
    []
  );

  const isConnected = status === "connected";
  const isConnecting = status === "connecting";

  const statusColor = isConnected
    ? colors.connected
    : isConnecting
    ? colors.connecting
    : colors.disconnected;

  const hasServerMismatch =
    isConnected &&
    activeServer &&
    selectedServer &&
    activeServer.id !== selectedServer.id;

  const countryTitle = selectedServer ? selectedServer.countryLong : "Fastest country";
  const serverCode = selectedServer
    ? selectedServer.hostName
      ? selectedServer.hostName.split(".")[0].toUpperCase()
      : selectedServer.ip
    : "US-FREE#114";

  const locationLabel = isConnected
    ? "Browsing safely from"
    : isConnecting
    ? readableStage || "Connecting to"
    : "Browsing safely from";

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingTop: insets.top + 12,
          paddingBottom: 16,
        },
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {/* Top Status Pill + Full Zoomed Map with Top/Bottom Fade */}
      <View style={styles.topSection}>
        <View style={styles.topStatusContainer}>
          <Animated.View style={pillAnimStyle}>
            <Surface
              elevation={1}
              style={[
                styles.statusPill,
                { backgroundColor: colors.card },
              ]}
            >
              {isConnecting ? (
                <ActivityIndicator size={16} color={statusColor} style={styles.statusIcon} />
              ) : (
                <MaterialCommunityIcons
                  name={isConnected ? "lock" : "lock-open-outline"}
                  size={17}
                  color={statusColor}
                  style={styles.statusIcon}
                />
              )}
              <Text variant="titleSmall" style={[styles.statusText, { color: statusColor }]}>
                {isConnected ? "Protected" : isConnecting ? "Connecting…" : "Not Protected"}
              </Text>
            </Surface>
          </Animated.View>
          {isConnected && tunnelInfo.localIp && (
            <Surface elevation={1} style={[styles.ipPill, { backgroundColor: colors.card }]}>
              <Text variant="labelMedium" style={{ color: colors.mutedForeground, fontVariant: ["tabular-nums"] }}>
                IP: {tunnelInfo.localIp}
              </Text>
            </Surface>
          )}
        </View>

        <VPNMap selectedServer={selectedServer} status={status} />
      </View>

      {/* Bottom Docked Section: Banners + Label + Action Card + Telemetry */}
      <View style={styles.bottomSection}>
        {connectionError && (
          <Card
            mode="contained"
            style={[
              styles.bannerCard,
              { backgroundColor: colors.destructive + "1A" },
            ]}
          >
            <View style={styles.bannerRow}>
              <MaterialCommunityIcons name="alert-circle-outline" size={20} color={colors.destructive} />
              <View style={styles.bannerTextCol}>
                <Text variant="labelLarge" style={{ color: colors.foreground }}>
                  {connectionError}
                </Text>
                {recoveryAction && (
                  <Button
                    mode="contained"
                    compact
                    buttonColor={colors.destructive}
                    textColor="#FFFFFF"
                    onPress={() => {
                      Haptics.selectionAsync();
                      recoveryAction.action();
                    }}
                    style={styles.recoveryBtn}
                  >
                    {recoveryAction.label}
                  </Button>
                )}
              </View>
              <IconButton icon="close" size={18} onPress={dismissError} accessibilityLabel="Dismiss error" />
            </View>
          </Card>
        )}

        {hasServerMismatch && (
          <Card
            mode="contained"
            style={[
              styles.bannerCard,
              { backgroundColor: colors.primary + "1A" },
            ]}
          >
            <View style={styles.bannerRow}>
              <MaterialCommunityIcons name="information-outline" size={20} color={colors.primary} />
              <View style={styles.bannerTextCol}>
                <Text variant="labelLarge" style={{ color: colors.foreground }}>
                  Active: {activeServer?.countryLong ?? "Active Tunnel"}
                </Text>
                <Text variant="bodySmall" style={{ color: colors.mutedForeground }}>
                  Next: {selectedServer?.countryLong}
                </Text>
              </View>
              <Button
                mode="contained"
                compact
                onPress={() => {
                  if (selectedServer) {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    void switchServer(selectedServer);
                  }
                }}
              >
                Switch
              </Button>
            </View>
          </Card>
        )}

        <View style={styles.labelSection}>
          <Text variant="labelMedium" style={{ color: colors.mutedForeground }}>
            {locationLabel}
          </Text>
        </View>

        <Card mode="elevated" elevation={1} style={[styles.mainCard, { backgroundColor: colors.card }]}>
          <View style={styles.mainCardInner}>
          <View style={styles.serverRowWrap}>
            <List.Item
              title={countryTitle}
              description={serverCode}
              titleStyle={{ color: colors.foreground, fontWeight: "600", fontSize: 16 }}
              descriptionStyle={{ color: colors.mutedForeground, fontSize: 13 }}
              onPress={() => {
                Haptics.selectionAsync();
                router.push({ pathname: "/servers", params: { returnTo: "vpn" } });
              }}
              disabled={isConnecting}
              style={styles.serverListItem}
              left={() => (
                <View style={styles.flagWrap}>
                  <CountryFlag
                    code={selectedServer?.countryShort ?? "US"}
                    width={34}
                    height={24}
                    borderRadius={4}
                  />
                </View>
              )}
              right={() => (
                <View style={styles.chevronWrap}>
                  <MaterialCommunityIcons name="chevron-right" size={22} color={colors.mutedForeground} />
                </View>
              )}
            />
            <IconButton
              icon="dots-horizontal"
              size={20}
              iconColor={colors.mutedForeground}
              onPress={() => menuSheetRef.current?.present()}
              accessibilityLabel="Server options menu"
            />
          </View>

          <Button
            mode={isConnecting ? "contained-tonal" : "contained"}
            buttonColor={isConnected ? colors.destructive : undefined}
            textColor={isConnected ? "#FFFFFF" : undefined}
            onPress={handleMainAction}
            disabled={!selectedServer && status === "disconnected"}
            contentStyle={styles.primaryBtnContent}
            style={styles.actionButton}
            labelStyle={styles.primaryBtnLabel}
          >
            {isConnected ? "Disconnect" : isConnecting ? "Cancel" : "Connect"}
          </Button>

          <Button
            mode="contained-tonal"
            onPress={() => {
              Haptics.selectionAsync();
              router.push({ pathname: "/servers", params: { returnTo: "vpn" } });
            }}
            contentStyle={styles.secondaryBtnContent}
            style={styles.actionButton}
            labelStyle={styles.secondaryBtnLabel}
          >
            Change server
          </Button>
          </View>
        </Card>

        {isConnected ? (
          <Surface
            elevation={0}
            style={[
              styles.telemetryCard,
              {
                backgroundColor: colors.card,
              },
            ]}
          >
            <View style={styles.telemetryRow}>
              <View style={styles.telemetryItem}>
                <Text variant="labelSmall" style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
                  Ping
                </Text>
                <TelemetryPingValue ping={selectedServer?.ping ?? 0} colors={colors} />
              </View>
              <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />
              <View style={styles.telemetryItem}>
                <Text variant="labelSmall" style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
                  DNS
                </Text>
                <Text variant="titleSmall" style={[styles.telemetryValue, { color: colors.foreground }]} numberOfLines={1}>
                  {tunnelInfo.dnsServers[0] ?? "System"}
                </Text>
              </View>
              <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />
              <View style={styles.telemetryItem}>
                <Text variant="labelSmall" style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
                  Traffic
                </Text>
                <Text variant="titleSmall" style={[styles.telemetryValue, { color: colors.foreground }]} numberOfLines={1}>
                  {formatBytes(tunnelInfo.bytesIn + tunnelInfo.bytesOut)}
                </Text>
              </View>
            </View>
          </Surface>
        ) : (
          selectedServer && (
            <Surface
              elevation={0}
              style={[
                styles.telemetryCard,
                {
                  backgroundColor: colors.card,
                },
              ]}
            >
              <View style={styles.telemetryRow}>
                <View style={styles.telemetryItem}>
                  <Text variant="labelSmall" style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
                    Ping
                  </Text>
                  <TelemetryPingValue ping={selectedServer.ping} colors={colors} />
                </View>
                <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />
                <View style={styles.telemetryItem}>
                  <Text variant="labelSmall" style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
                    Speed
                  </Text>
                  <Text variant="titleSmall" style={[styles.telemetryValue, { color: colors.foreground }]}>
                    {selectedServer.speedMbps} Mbps
                  </Text>
                </View>
                <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />
                <View style={styles.telemetryItem}>
                  <Text variant="labelSmall" style={[styles.telemetryLabel, { color: colors.mutedForeground }]}>
                    Sessions
                  </Text>
                  <Text variant="titleSmall" style={[styles.telemetryValue, { color: colors.foreground }]}>
                    {selectedServer.sessions}
                  </Text>
                </View>
              </View>
            </Surface>
          )
        )}
      </View>

      {/* Server Options Bottom Sheet */}
      <BottomSheetModal
        ref={menuSheetRef}
        enableDynamicSizing
        enablePanDownToClose
        backdropComponent={renderBackdrop}
        backgroundStyle={{ backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24 }}
        handleIndicatorStyle={{ backgroundColor: colors.border, width: 36, height: 5 }}
      >
        <BottomSheetView style={{ paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom + 16, 24) }}>
          <Text variant="titleMedium" style={{ color: colors.foreground, fontWeight: "700", paddingHorizontal: 8 }}>
            Server Options
          </Text>
          <Text variant="bodySmall" style={{ color: colors.mutedForeground, paddingHorizontal: 8, marginTop: 2, marginBottom: 10 }}>
            {countryTitle} ({serverCode})
          </Text>
          <Divider />
          <List.Item
            title={exporting ? "Sharing profile…" : "Share VPN profile (.ovpn)"}
            left={(props) => <List.Icon {...props} icon="share-variant-outline" color={colors.primary} />}
            onPress={() => {
              menuSheetRef.current?.dismiss();
              void exportProfile();
            }}
          />
          <List.Item
            title="Browse all locations"
            left={(props) => <List.Icon {...props} icon="earth" color={colors.primary} />}
            onPress={() => {
              menuSheetRef.current?.dismiss();
              router.push({ pathname: "/servers", params: { returnTo: "vpn" } });
            }}
          />
          <Button
            mode="contained-tonal"
            onPress={() => menuSheetRef.current?.dismiss()}
            style={{ marginTop: 8, borderRadius: 12 }}
          >
            Close
          </Button>
        </BottomSheetView>
      </BottomSheetModal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "space-between",
  },
  topSection: {
    width: "100%",
  },
  bottomSection: {
    width: "100%",
    gap: 12,
    paddingTop: 4,
  },
  topStatusContainer: {
    alignItems: "center",
    marginBottom: 4,
    paddingHorizontal: 20,
    gap: 8,
    zIndex: 4,
  },
  ipPill: {
    paddingVertical: 5,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 24,
  },
  statusIcon: {
    marginRight: 8,
  },
  statusText: {
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  bannerCard: {
    marginHorizontal: 20,
    borderRadius: 20,
  },
  bannerRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 10,
  },
  bannerTextCol: {
    flex: 1,
    gap: 4,
  },
  recoveryBtn: {
    alignSelf: "flex-start",
    marginTop: 4,
    borderRadius: 12,
  },
  labelSection: {
    paddingHorizontal: 26,
  },
  mainCard: {
    marginHorizontal: 20,
    borderRadius: 24,
    overflow: "hidden",
  },
  mainCardInner: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  serverRowWrap: {
    flexDirection: "row",
    alignItems: "center",
  },
  serverListItem: {
    flex: 1,
    paddingVertical: 0,
    paddingRight: 0,
  },
  flagWrap: {
    justifyContent: "center",
    marginRight: 4,
  },
  chevronWrap: {
    justifyContent: "center",
  },
  actionButton: {
    borderRadius: 16,
  },
  primaryBtnContent: {
    height: 52,
  },
  primaryBtnLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
  secondaryBtnContent: {
    height: 48,
  },
  secondaryBtnLabel: {
    fontSize: 15,
    fontWeight: "600",
  },
  telemetryCard: {
    marginHorizontal: 20,
    borderRadius: 22,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  telemetryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  telemetryItem: {
    alignItems: "center",
    flex: 1,
    gap: 2,
  },
  telemetryLabel: {
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  telemetryValue: {
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  verticalDivider: {
    width: StyleSheet.hairlineWidth,
    height: 24,
  },
});
