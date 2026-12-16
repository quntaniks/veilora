import { MaterialCommunityIcons as Icon } from "@expo/vector-icons";
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import {
  Button,
  Card,
  Divider,
  IconButton,
  List,
  Text,
} from "react-native-paper";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  cancelAnimation,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CountryFlag } from "@/components/CountryFlag";
import { VPNMap } from "@/components/VPNMap";
import { useVPN } from "@/context/VPNContext";
import { MapPalette, useColors } from "@/hooks/useColors";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Timer({ start, large }: { start: number | null; large: boolean }) {
  const c = useColors();
  const [time, setTime] = useState(Date.now);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || !start) return;
    setTime(Date.now());
    const id = setInterval(() => setTime(Date.now()), 1000);
    return () => clearInterval(id);
  }, [start, focused]);
  const sec = start ? Math.max(0, Math.floor((time - start) / 1000)) : 0;
  return (
    <Text
      adjustsFontSizeToFit
      numberOfLines={1}
      style={{
        color: c.foreground,
        fontVariant: ["tabular-nums"],
        fontSize: large ? 53 : 30,
        fontWeight: "400",
        letterSpacing: large ? -2 : -1,
        flexShrink: 1,
      }}
    >
      {[Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60]
        .map((n) => String(n).padStart(2, "0"))
        .join(":")}
    </Text>
  );
}

function Power({
  label,
  onPress,
  disabled,
  busy,
}: {
  label: string;
  onPress: () => void;
  disabled: boolean;
  busy: boolean;
}) {
  const c = useColors();
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value =
      busy && focused && !reduced
        ? withRepeat(withTiming(1, { duration: 1300 }), -1, false)
        : 0;
    return () => cancelAnimation(pulse);
  }, [busy, focused, reduced, pulse]);
  const wave = useAnimatedStyle(() => ({
    opacity: 0.34 * (1 - pulse.value),
    transform: [{ scale: 1 + pulse.value * 0.22 }],
  }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        alignItems: "center",
        opacity: disabled ? 0.45 : pressed ? 0.72 : 1,
        gap: 10,
      })}
    >
      <View style={[styles.orbit, { backgroundColor: c.badgeBg }]}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: 80, borderWidth: 1, borderColor: c.primary },
            wave,
          ]}
        />
        <LinearGradient
          colors={["#32FFD1", "#16D9ED"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={[styles.power, { borderColor: c.background }]}
        >
          <Icon name={busy ? "close" : "power"} color="#05211F" size={54} />
        </LinearGradient>
      </View>
      <Text style={{ color: c.foreground, fontSize: 17, fontWeight: "600" }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function SessionView({ map = false }: { map?: boolean }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { fontScale, width } = useWindowDimensions();
  const compact = fontScale > 1.3 || width < 350;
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
    loadingServers,
  } = useVPN();
  const menuSheetRef = useRef<BottomSheetModal>(null);
  const isConnected = status === "connected";
  const isConnecting = status === "connecting";
  const hasServerMismatch =
    isConnected &&
    activeServer &&
    selectedServer &&
    activeServer.id !== selectedServer.id;
  const countryTitle =
    (isConnected && activeServer?.countryLong) ||
    selectedServer?.countryLong ||
    (loadingServers ? "Finding locations…" : "Choose a location");
  const serverCode =
    (isConnected && activeServer?.name) ||
    selectedServer?.hostName ||
    "Browse available servers";
  const countryCode =
    (isConnected && activeServer?.countryShort) || selectedServer?.countryShort;
  const browse = () => router.navigate("/servers");
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const action = async () => {
    if (lock.current) return;
    if (!selectedServer && status === "disconnected") {
      browse();
      return;
    }
    lock.current = true;
    setPending(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      if (status === "disconnected") await connect();
      else await disconnect();
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  const renderBackdrop = useCallback(
    (props: React.ComponentProps<typeof BottomSheetBackdrop>) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
      />
    ),
    [],
  );
  const label = isConnected
    ? "Disconnect"
    : isConnecting
      ? "Cancel"
      : selectedServer
        ? "Connect"
        : "Choose location";
  const statusText = isConnected
    ? "Connected"
    : isConnecting
      ? readableStage || "Connecting…"
      : "Disconnected";
  const ink = isConnected
    ? colors.connected
    : isConnecting
      ? colors.connecting
      : colors.mutedForeground;
  const metrics = isConnected
    ? [
        ["Download", formatBytes(tunnelInfo.bytesIn)],
        ["Upload", formatBytes(tunnelInfo.bytesOut)],
      ]
    : [
        [
          "Latency",
          selectedServer && selectedServer.ping > 0
            ? selectedServer.ping + " ms"
            : "—",
        ],
        [
          "Reported speed",
          selectedServer?.speedMbps ? selectedServer.speedMbps + " Mbps" : "—",
        ],
      ];
  const stats = (
    <View style={[styles.row, { flexWrap: "wrap", gap: 12 }]}>
      {metrics.map(([name, value], i) => (
        <View key={name} style={{ flex: 1, minWidth: 105, gap: 5 }}>
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>
            {name}
          </Text>
          <View style={styles.row}>
            <Icon
              name={
                isConnected
                  ? i
                    ? "arrow-up"
                    : "arrow-down"
                  : i
                    ? "speedometer"
                    : "pulse"
              }
              size={19}
              color={i ? "#F87D70" : colors.primary}
            />
            <Text
              style={{
                color: colors.foreground,
                fontSize: 17,
                flexShrink: 1,
                fontVariant: ["tabular-nums"],
              }}
            >
              {value}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
  return (
    <ScrollView
      style={{
        backgroundColor: map
          ? colors.dark
            ? "#121316"
            : "#F8F8F6"
          : colors.background,
      }}
      contentContainerStyle={{
        paddingTop: insets.top + 6,
        paddingBottom: 26,
        flexGrow: 1,
      }}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.row, { paddingHorizontal: 12 }]}>
        <IconButton
          style={{ minWidth: 48, minHeight: 48, margin: 0 }}
          icon={map ? "shield-outline" : "arrow-left"}
          accessibilityLabel={map ? "Locations" : "Return to map"}
          onPress={() => (map ? browse() : router.navigate("/"))}
        />
        <Text
          style={{
            flex: 1,
            textAlign: "center",
            fontWeight: "600",
            fontSize: 17,
          }}
        >
          {map ? "Veilora" : "Connection details"}
        </Text>
        <IconButton
          style={{ minWidth: 48, minHeight: 48, margin: 0 }}
          icon="dots-horizontal"
          accessibilityLabel="Server options"
          onPress={() => menuSheetRef.current?.present()}
        />
      </View>
      {map ? (
        <View style={{ flexGrow: 1, justifyContent: "center" }}>
          <MapPalette.Provider value={true}>
            <VPNMap
              selectedServer={isConnected && activeServer ? activeServer : selectedServer}
              status={status}
            />
          </MapPalette.Provider>
        </View>
      ) : (
        <View
          style={{
            alignItems: "center",
            justifyContent: "space-evenly",
            gap: 24,
            padding: 24,
            flexGrow: 1,
          }}
        >
          <View style={{ alignItems: "center", gap: 6, width: "100%" }}>
            <Text style={{ color: ink }} accessibilityLiveRegion="polite">
              {statusText}
            </Text>
            <Timer large start={isConnected ? tunnelInfo.connectedAt : null} />
          </View>
          {stats}
          <Power
            label={label}
            onPress={action}
            disabled={pending}
            busy={isConnecting}
          />
        </View>
      )}
      <View
        style={{
          width: "100%",
          maxWidth: 600,
          alignSelf: "center",
          paddingHorizontal: 18,
          gap: 12,
        }}
      >
        {connectionError && (
          <Card
            mode="contained"
            style={[
              styles.bannerCard,
              { backgroundColor: colors.destructive + "1A" },
            ]}
          >
            <View style={styles.bannerRow}>
              <Icon
                name="alert-circle-outline"
                size={20}
                color={colors.destructive}
              />
              <View style={styles.bannerTextCol}>
                <Text variant="labelLarge" style={{ color: colors.foreground }}>
                  {connectionError}
                </Text>
                {recoveryAction && (
                  <Button
                    mode="contained"
                    compact
                    buttonColor={colors.destructive}
                    textColor={colors.dark ? "#16191C" : "#FFFFFF"}
                    onPress={() => {
                      Haptics.selectionAsync();
                      if (recoveryAction.label === "Choose Another Server")
                        browse();
                      else void recoveryAction.action();
                    }}
                    style={styles.recoveryBtn}
                  >
                    {recoveryAction.label}
                  </Button>
                )}
              </View>
              <IconButton
                style={{ minWidth: 48, minHeight: 48, margin: 0 }}
                icon="close"
                size={18}
                onPress={dismissError}
                accessibilityLabel="Dismiss error"
              />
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
              <Icon
                name="information-outline"
                size={20}
                color={colors.primary}
              />
              <View style={styles.bannerTextCol}>
                <Text variant="labelLarge" style={{ color: colors.foreground }}>
                  Active: {activeServer?.countryLong ?? "Active Tunnel"}
                </Text>
                <Text
                  variant="bodySmall"
                  style={{ color: colors.mutedForeground }}
                >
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

        <View
          style={{
            backgroundColor: colors.card,
            padding: 18,
            borderRadius: 25,
            gap: 16,
          }}
        >
          {map && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Connection details"
              onPress={() => router.navigate("/connection")}
              style={[styles.row, { flexWrap: "wrap", minHeight: 48 }]}
            >
              <Timer
                start={isConnected ? tunnelInfo.connectedAt : null}
                large={false}
              />
              <Text
                style={{ color: ink, marginLeft: "auto", flexShrink: 1 }}
                accessibilityLiveRegion="polite"
              >
                {statusText}
              </Text>
              <View
                style={[styles.round, { backgroundColor: colors.secondary }]}
              >
                <Icon
                  name="chevron-right"
                  color={colors.foreground}
                  size={22}
                />
              </View>
            </Pressable>
          )}
          {map && <Divider />}
          <Pressable
            accessibilityRole="button"
            onPress={browse}
            disabled={isConnecting}
            style={[styles.row, { minHeight: 48 }]}
          >
            <View
              style={[
                styles.round,
                { backgroundColor: colors.secondary, width: 46, height: 46 },
              ]}
            >
              {countryCode ? (
                <CountryFlag
                  code={countryCode}
                  width={28}
                  height={28}
                  borderRadius={14}
                />
              ) : (
                <Icon name="earth" color={colors.primary} size={23} />
              )}
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ fontSize: 17, fontWeight: "600" }}>
                {countryTitle}
              </Text>
              <Text
                numberOfLines={1}
                style={{ color: colors.mutedForeground, fontSize: 13 }}
              >
                {serverCode}
              </Text>
            </View>
            {!compact && <Text style={{ color: colors.primary }}>Change</Text>}
            <Icon
              name="chevron-right"
              size={18}
              color={colors.mutedForeground}
            />
          </Pressable>
          {map ? (
            stats
          ) : (
            <View style={[styles.row, { flexWrap: "wrap" }]}>
              {[
                ["Tunnel IP", tunnelInfo.localIp],
                ["DNS", tunnelInfo.dnsServers.join(", ")],
              ].map(([title, value]) => (
                <View key={title} style={{ flex: 1, minWidth: 110, gap: 5 }}>
                  <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>
                    {title}
                  </Text>
                  <Text selectable>{isConnected && value ? value : "—"}</Text>
                </View>
              ))}
            </View>
          )}
          {map && (
            <Button
              mode="contained"
              icon={isConnecting ? "close" : "power"}
              disabled={pending}
              onPress={action}
              contentStyle={{ minHeight: 52 }}
              labelStyle={{ fontSize: 16, fontWeight: "700" }}
            >
              {label}
            </Button>
          )}
        </View>
      </View>
      <BottomSheetModal
        ref={menuSheetRef}
        enableDynamicSizing
        enablePanDownToClose
        backdropComponent={renderBackdrop}
        backgroundStyle={{
          backgroundColor: colors.card,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
        }}
        handleIndicatorStyle={{
          backgroundColor: colors.border,
          width: 36,
          height: 5,
        }}
      >
        <BottomSheetView
          style={{
            paddingHorizontal: 16,
            paddingBottom: Math.max(insets.bottom + 16, 24),
          }}
        >
          <Text
            variant="titleMedium"
            style={{
              color: colors.foreground,
              fontWeight: "700",
              paddingHorizontal: 8,
            }}
          >
            Server Options
          </Text>
          <Text
            variant="bodySmall"
            style={{
              color: colors.mutedForeground,
              paddingHorizontal: 8,
              marginTop: 2,
              marginBottom: 10,
            }}
          >
            {countryTitle} ({serverCode})
          </Text>
          <Divider />
          <List.Item
            disabled={exporting || !selectedServer}
            title={exporting ? "Sharing profile…" : "Share VPN profile (.ovpn)"}
            left={(props) => (
              <List.Icon
                {...props}
                icon="share-variant-outline"
                color={colors.primary}
              />
            )}
            onPress={() => {
              menuSheetRef.current?.dismiss();
              void exportProfile();
            }}
          />
          <List.Item
            title="Browse all locations"
            left={(props) => (
              <List.Icon {...props} icon="earth" color={colors.primary} />
            )}
            onPress={() => {
              menuSheetRef.current?.dismiss();
              browse();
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
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  round: {
    width: 36,
    height: 36,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  orbit: {
    width: 148,
    height: 148,
    borderRadius: 74,
    alignItems: "center",
    justifyContent: "center",
  },
  power: {
    width: 124,
    height: 124,
    borderRadius: 62,
    borderWidth: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  bannerCard: { borderRadius: 18 },
  bannerRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    gap: 8,
    flexWrap: "wrap",
  },
  bannerTextCol: { flex: 1, minWidth: 120 },
  recoveryBtn: { alignSelf: "flex-start", marginTop: 6 },
});
