import { LinearGradient } from "expo-linear-gradient";
import { useIsFocused } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import {
  BottomSheetBackdrop,
  BottomSheetFlatList,
  BottomSheetTextInput,
  BottomSheetModal,
} from "@gorhom/bottom-sheet";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  BackHandler,
  FlatList,
  Keyboard,
  useWindowDimensions,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import {
  ActivityIndicator,
  Button,
  Card,
  Divider,
  IconButton,
  Searchbar,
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
import { VPNServer, useVPN } from "@/context/VPNContext";
import { useColors } from "@/hooks/useColors";

const FAVORITE_STAR_COLOR = "#F59E0B";

interface CountryGroupItem {
  key: string;
  countryCode: string;
  countryName: string;
  bestServer: VPNServer;
  minPing: number;
  servers: VPNServer[];
  isCustom?: boolean;
}

function PingBadge({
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
        withTiming(1, { duration: 550 }),
      ),
      -1,
      false,
    );
  }, [ping, reducedMotion, pulse]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  if (ping === 0) {
    return (
      <Animated.View
        style={[
          styles.pingBadge,
          { backgroundColor: colors.secondary },
          pulseStyle,
        ]}
      >
        <Text
          variant="labelMedium"
          style={[styles.pingText, { color: colors.mutedForeground }]}
        >
          â€¦
        </Text>
      </Animated.View>
    );
  }

  if (ping < 0) {
    return (
      <View style={[styles.pingBadge, { backgroundColor: colors.secondary }]}>
        <Text
          variant="labelMedium"
          style={[styles.pingText, { color: colors.mutedForeground }]}
        >
          â€”
        </Text>
      </View>
    );
  }

  const color =
    ping < 80
      ? colors.connected
      : ping < 180
        ? colors.connecting
        : colors.disconnected;

  return (
    <View style={[styles.pingBadge, { backgroundColor: color + "1A" }]}>
      <Text variant="labelMedium" style={[styles.pingText, { color }]}>
        {ping} ms
      </Text>
    </View>
  );
}

function CountrySkeletonList({
  colors,
}: {
  colors: ReturnType<typeof useColors>;
}) {
  const reducedMotion = useReducedMotion();
  const shimmer = useSharedValue(0.85);

  useEffect(() => {
    if (reducedMotion) {
      shimmer.value = 0.65;
      return;
    }
    shimmer.value = withRepeat(
      withSequence(
        withTiming(0.38, { duration: 600 }),
        withTiming(0.85, { duration: 600 }),
      ),
      -1,
      false,
    );
  }, [reducedMotion, shimmer]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: shimmer.value,
  }));

  return (
    <View style={styles.skeletonList}>
      {[0, 1, 2, 3, 4, 5].map((idx) => (
        <Card
          key={idx}
          mode="contained"
          style={[styles.countryCard, { backgroundColor: colors.card }]}
        >
          <Animated.View style={[styles.skeletonRow, animStyle]}>
            <View
              style={[
                styles.skeletonFlag,
                { backgroundColor: colors.secondary },
              ]}
            />
            <View style={styles.skeletonTextCol}>
              <View
                style={[
                  styles.skeletonTitle,
                  { backgroundColor: colors.secondary },
                ]}
              />
              <View
                style={[
                  styles.skeletonSub,
                  { backgroundColor: colors.secondary },
                ]}
              />
            </View>
            <View
              style={[
                styles.skeletonPill,
                { backgroundColor: colors.secondary },
              ]}
            />
          </Animated.View>
        </Card>
      ))}
    </View>
  );
}

function FavoriteStarButton({
  isFavorite,
  disabled,
  label,
  onToggle,
}: {
  isFavorite: boolean;
  disabled: boolean;
  label: string;
  onToggle: () => void;
}) {
  const colors = useColors();
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      scale.value = 1;
      return;
    }
    scale.value = isFavorite ? 1.18 : 1;
    if (isFavorite) {
      scale.value = withSpring(1, { damping: 12, stiffness: 320 });
    }
  }, [isFavorite, reducedMotion, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onToggle();
      }}
      disabled={disabled}
      android_ripple={{
        color: FAVORITE_STAR_COLOR + "30",
        borderless: true,
        radius: 22,
      }}
      accessibilityRole="togglebutton"
      accessibilityState={{ checked: isFavorite, disabled }}
      accessibilityLabel={label}
      style={styles.starButton}
    >
      <Animated.View style={animStyle}>
        <Ionicons
          name={isFavorite ? "star" : "star-outline"}
          size={21}
          color={isFavorite ? FAVORITE_STAR_COLOR : colors.mutedForeground}
        />
      </Animated.View>
    </Pressable>
  );
}

export default function ServersScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 350 || fontScale > 1.25;
  const focused = useIsFocused();

  const {
    status,
    servers,
    loadingServers,
    serverRefreshError,
    selectedServer,
    selectServer,
    connect,
    switchServer,
    addCustomServer,
    removeCustomServer,
    refreshServers,
    probeCountryServers,
    serverSearchQuery,
    setServerSearchQuery,
  } = useVPN();

  const sheetRef = useRef<BottomSheetModal>(null);
  const snapPoints = useMemo(() => ["62%", "88%"], []);

  const [favoriteIds, setFavoriteIds] = useState<string[] | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [activeCountryKey, setActiveCountryKey] = useState<string | null>(null);
  const [editing, setEditing] = useState<VPNServer | null>(null);
  const [profileName, setProfileName] = useState("");
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const showSkeleton = loadingServers && servers.length === 0;

  useEffect(() => {
    AsyncStorage.getItem("@vpn/favorite_server_ids")
      .then((value) => {
        const ids: unknown = value ? JSON.parse(value) : [];
        setFavoriteIds(
          Array.isArray(ids)
            ? ids.filter((id): id is string => typeof id === "string")
            : [],
        );
      })
      .catch(() => setFavoriteIds([]));
  }, []);

  useEffect(() => {
    if (favoriteIds) {
      AsyncStorage.setItem(
        "@vpn/favorite_server_ids",
        JSON.stringify(favoriteIds),
      ).catch(() => {});
    }
  }, [favoriteIds]);

  useEffect(() => {
    const showSub = Keyboard.addListener("keyboardDidShow", () =>
      setKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardVisible(false),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (!focused) return;
    const onBackPress = () => {
      if (keyboardVisible) {
        Keyboard.dismiss();
        return true;
      }
      if (activeCountryKey) {
        sheetRef.current?.dismiss();
        return true;
      }

      return false;
    };
    const sub = BackHandler.addEventListener("hardwareBackPress", onBackPress);
    return () => sub.remove();
  }, [focused, keyboardVisible, activeCountryKey]);

  const countries = useMemo<CountryGroupItem[]>(() => {
    const query = serverSearchQuery.trim().toLowerCase();
    const filtered = servers.filter((server) => {
      if (favoritesOnly && !favoriteIds?.includes(server.id)) return false;
      return (
        !query ||
        [
          server.countryLong,
          server.countryShort,
          server.operator,
          server.hostName,
          server.ip,
        ].some((value) => value.toLowerCase().includes(query))
      );
    });

    const map = new Map<string, VPNServer[]>();
    for (const srv of filtered) {
      const key = srv.custom
        ? "__CUSTOM__"
        : (srv.countryShort || srv.countryLong || "OTHER").toUpperCase();
      const list = map.get(key);
      if (list) list.push(srv);
      else map.set(key, [srv]);
    }

    const out: CountryGroupItem[] = [];
    for (const [key, list] of map.entries()) {
      const sorted = [...list].sort((a, b) => {
        const aReach = a.ping > 0;
        const bReach = b.ping > 0;
        if (aReach !== bReach) return aReach ? -1 : 1;
        if (aReach && bReach && a.ping !== b.ping) return a.ping - b.ping;
        if (a.ping === 0 && b.ping < 0) return -1;
        if (b.ping === 0 && a.ping < 0) return 1;
        return b.score - a.score;
      });
      const best = sorted[0];
      const isCustom = key === "__CUSTOM__";
      out.push({
        key,
        countryCode: isCustom ? "" : best.countryShort || key,
        countryName: isCustom ? "Custom Profiles" : best.countryLong || key,
        bestServer: best,
        minPing: best.ping,
        servers: sorted,
        isCustom,
      });
    }

    return out.sort((a, b) => {
      if (a.isCustom !== b.isCustom) return a.isCustom ? -1 : 1;
      const aReach = a.minPing > 0;
      const bReach = b.minPing > 0;
      if (aReach !== bReach) return aReach ? -1 : 1;
      if (aReach && bReach && a.minPing !== b.minPing) {
        return a.minPing - b.minPing;
      }
      return b.servers.length - a.servers.length;
    });
  }, [servers, serverSearchQuery, favoritesOnly, favoriteIds]);

  const recommended = countries.filter(
    (c) => !c.isCustom && c.bestServer.ovpnConfigBase64 && c.minPing >= 0,
  );
  const first = recommended[0];
  const second = recommended[1];
  const activeCountry = useMemo(
    () => countries.find((c) => c.key === activeCountryKey) ?? null,
    [countries, activeCountryKey],
  );

  const editProfile = async (profile: VPNServer, remove: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      if (remove) {
        await removeCustomServer(profile.id);
        setFavoriteIds(ids => ids?.filter(id => id !== profile.id) ?? null);
      } else {
        await addCustomServer({ ...profile, hostName: profileName.trim() });
      }
      setEditing(null);
      sheetRef.current?.dismiss();
    } catch (error) {
      Alert.alert("Profile change failed", error instanceof Error ? error.message : "Try again.");
    } finally {
      setSaving(false);
    }
  };

  const connectAndReturn = (server: VPNServer) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    sheetRef.current?.dismiss();
    selectServer(server);
    if (status === "connected" || status === "connecting") {
      void switchServer(server);
    } else {
      void connect(server);
    }
    router.navigate("/");
  };

  const openCountrySheet = (key: string) => {
    Haptics.selectionAsync();
    Keyboard.dismiss();
    setActiveCountryKey(key);

    void probeCountryServers(key);
  };

  useEffect(() => {
    if (!activeCountryKey) return;
    const id = requestAnimationFrame(() => {
      sheetRef.current?.present();
    });
    return () => cancelAnimationFrame(id);
  }, [activeCountryKey]);

  const toggleFavorite = (serverId: string) => {
    setFavoriteIds((ids) => {
      if (!ids) return ids;
      return ids.includes(serverId)
        ? ids.filter((id) => id !== serverId)
        : [...ids, serverId];
    });
  };

  const renderBackdrop = useCallback(
    (props: any) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior="close"
      />
    ),
    [],
  );

  const importProfile = async () => {
    setImporting(true);
    let cachedFile: string | undefined;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const file = result.assets[0];
      cachedFile = file.uri;
      const info = await FileSystem.getInfoAsync(file.uri);
      if (
        !/\.ovpn$/i.test(file.name) ||
        !info.exists ||
        info.isDirectory ||
        info.size > 256 * 1024
      ) {
        throw new Error("Choose an .ovpn file no larger than 256 KB.");
      }
      const profile = await FileSystem.readAsStringAsync(file.uri);
      const remote = /^\s*remote\s+([^\s#;"']+)/im.exec(profile)?.[1];
      if (!remote || !/^\s*<ca>\s*$/im.test(profile)) {
        throw new Error(
          "Use a self-contained profile with an inline CA certificate and a remote server.",
        );
      }
      if (/^\s*auth-user-pass(?:\s|$)/im.test(profile)) {
        throw new Error(
          "This importer supports profiles that do not require a username or password.",
        );
      }
      const ovpnConfigBase64 = await FileSystem.readAsStringAsync(file.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await addCustomServer({
        id: `custom:${file.name}:${remote}`,
        hostName: file.name.replace(/\.ovpn$/i, ""),
        ip: remote,
        countryLong: "Custom server",
        countryShort: "",
        operator: "Imported profile",
        score: 0,
        ping: 0,
        speedMbps: 0,
        sessions: 0,
        custom: true,
        ovpnConfigBase64,
      });
      setFavoritesOnly(false);
      setServerSearchQuery("");
    } catch (error) {
      Alert.alert(
        "Could not add server",
        error instanceof Error ? error.message : "Try again.",
      );
    } finally {
      if (
        cachedFile?.startsWith(
          FileSystem.cacheDirectory ?? "file://unavailable/",
        )
      ) {
        await FileSystem.deleteAsync(cachedFile, { idempotent: true }).catch(
          () => {},
        );
      }
      setImporting(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.headerArea, { paddingTop: insets.top + 18 }]}>
        <View style={styles.titleRow}>
          <Searchbar
            placeholder="Search locations"
            onChangeText={setServerSearchQuery}
            value={serverSearchQuery}
            style={[
              { flex: 1 },
              styles.searchBar,
              { backgroundColor: colors.card },
            ]}
            inputStyle={styles.searchInput}
            elevation={0}
            accessibilityLabel="Search countries or servers"
          />

          <IconButton
            icon="refresh"
            loading={loadingServers}
            disabled={loadingServers}
            size={22}
            iconColor={colors.foreground}
            containerColor={colors.card}
            style={{ margin: 0, marginLeft: 10, width: 48, height: 48 }}
            accessibilityLabel="Refresh locations"
            onPress={refreshServers}
          />
        </View>
        {serverRefreshError && (
          <Card
            mode="contained"
            style={[
              styles.errorCard,
              { backgroundColor: colors.connecting + "1A" },
            ]}
          >
            <View style={styles.errorRow}>
              <Ionicons
                name="warning-outline"
                size={18}
                color={colors.connecting}
              />
              <Text
                variant="bodySmall"
                style={{ flex: 1, color: colors.foreground }}
                numberOfLines={2}
              >
                {serverRefreshError}
              </Text>
              <Button
                mode="contained"
                compact
                buttonColor={colors.connecting}
                textColor="#15191B"
                onPress={refreshServers}
              >
                Retry
              </Button>
            </View>
          </Card>
        )}
      </View>

      {showSkeleton && countries.length === 0 ? (
        <View style={{ paddingHorizontal: 20, paddingTop: 4 }}>
          <CountrySkeletonList colors={colors} />
        </View>
      ) : (
        <FlatList
          ListHeaderComponent={
            <View style={{ gap: 16, paddingBottom: 6 }}>
              {!favoritesOnly &&
                !serverSearchQuery.trim() &&
                first &&
                !keyboardVisible && (
                  <>
                    <Text
                      style={{
                        fontSize: 28,
                        fontWeight: "600",
                        letterSpacing: -0.9,
                        color: colors.foreground,
                      }}
                    >
                      {status === "connected"
                        ? "Switch location"
                        : "Connect securely"}
                    </Text>
                    <View
                      style={{
                        flexDirection: narrow ? "column" : "row",
                        gap: 10,
                      }}
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={"Connect to " + first.countryName}
                        onPress={() => connectAndReturn(first.bestServer)}
                        style={({ pressed }) => ({
                          flex: narrow ? undefined : 1,
                          borderRadius: 24,
                          overflow: "hidden",
                          opacity: pressed ? 0.76 : 1,
                        })}
                      >
                        <LinearGradient
                          colors={[
                            colors.dark ? "#1E302F" : "#D9F9F1",
                            colors.card,
                          ]}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 0.9, y: 0.85 }}
                          style={{
                            flexGrow: 1,
                            justifyContent: "space-between",
                            gap: 12,
                            padding: 16,
                          }}
                        >
                          <CountryFlag
                            code={first.countryCode}
                            width={32}
                            height={32}
                            borderRadius={16}
                          />
                          <View style={{ gap: 4 }}>
                            <Text
                              style={{
                                fontSize: 19,
                                fontWeight: "600",
                                color: colors.foreground,
                              }}
                            >
                              {first.countryName}
                            </Text>
                            <Text
                              style={{
                                color: colors.mutedForeground,
                                fontSize: 13,
                              }}
                            >
                              {first.minPing > 0
                                ? "Lowest latency"
                                : "Recommended"}
                            </Text>
                          </View>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "baseline",
                              gap: 5,
                              flexWrap: "wrap",
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 34,
                                letterSpacing: -1,
                                color: colors.foreground,
                              }}
                            >
                              {first.minPing > 0
                                ? first.minPing
                                : first.servers.length}
                            </Text>
                            <Text
                              style={{
                                fontSize: 14,
                                color: colors.mutedForeground,
                              }}
                            >
                              {first.minPing > 0
                                ? "ms"
                                : first.servers.length === 1
                                  ? "server"
                                  : "servers"}
                            </Text>
                          </View>
                          <View
                            style={{
                              alignSelf: "flex-end",
                              backgroundColor: colors.primary,
                              borderRadius: 22,
                              padding: 10,
                            }}
                          >
                            <Ionicons
                              name="power"
                              color={colors.primaryForeground}
                              size={21}
                            />
                          </View>
                        </LinearGradient>
                      </Pressable>
                      <View style={{ flex: narrow ? undefined : 1, gap: 10 }}>
                        {second && (
                          <Pressable
                            onPress={() => connectAndReturn(second.bestServer)}
                            accessibilityRole="button"
                            accessibilityLabel={
                              "Connect to " + second.countryName
                            }
                            style={({ pressed }) => [
                              styles.tile,
                              {
                                backgroundColor: colors.card,
                                opacity: pressed ? 0.72 : 1,
                              },
                            ]}
                          >
                            <View style={styles.tileRow}>
                              <CountryFlag
                                code={second.countryCode}
                                width={24}
                                height={24}
                                borderRadius={12}
                              />
                              <Text
                                style={{
                                  flex: 1,
                                  fontWeight: "600",
                                  fontSize: 15,
                                }}
                              >
                                {second.countryName}
                              </Text>
                            </View>
                            <View style={styles.tileRow}>
                              <Text
                                style={{
                                  flex: 1,
                                  color: colors.mutedForeground,
                                  fontSize: 13,
                                }}
                              >
                                {second.minPing > 0
                                  ? second.minPing + " ms"
                                  : second.servers.length + " servers"}
                              </Text>
                              <View
                                style={{
                                  padding: 8,
                                  backgroundColor: colors.primary,
                                  borderRadius: 20,
                                }}
                              >
                                <Ionicons
                                  name="power"
                                  color={colors.primaryForeground}
                                  size={18}
                                />
                              </View>
                            </View>
                          </Pressable>
                        )}
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => router.navigate("/")}
                          style={[
                            styles.tile,
                            { backgroundColor: colors.card },
                          ]}
                        >
                          <View style={styles.tileRow}>
                            <Ionicons
                              name="map-outline"
                              color={colors.primary}
                              size={21}
                            />
                            <Text
                              style={{
                                flex: 1,
                                fontWeight: "600",
                                fontSize: 15,
                              }}
                            >
                              View map
                            </Text>
                          </View>
                          <Text
                            style={{
                              color: colors.mutedForeground,
                              fontSize: 13,
                            }}
                          >
                            {recommended.length}{" "}
                            {recommended.length === 1
                              ? "location"
                              : "locations"}{" "}
                            available
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </>
                )}
              <View
                style={{
                  flexDirection: "row",
                  padding: 4,
                  backgroundColor: colors.card,
                  borderRadius: 26,
                }}
              >
                {["All", "Favorites", "Import"].map((name, i) => {
                  const active = i === (favoritesOnly ? 1 : 0);
                  return (
                    <Pressable
                      key={name}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      disabled={i === 2 && importing}
                      onPress={() => {
                        if (i === 2) void importProfile();
                        else setFavoritesOnly(i === 1);
                      }}
                      style={{
                        flex: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 24,
                        minHeight: 48,
                        backgroundColor: active
                          ? colors.secondary
                          : "transparent",
                      }}
                    >
                      <Text
                        style={{
                          fontWeight: active ? "700" : "500",
                          fontSize: 14,
                          color: active
                            ? colors.foreground
                            : colors.mutedForeground,
                        }}
                      >
                        {i === 2 && importing ? "Addingâ€¦" : name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.tileRow}>
                <Text style={{ flex: 1, fontSize: 21, fontWeight: "600" }}>
                  {favoritesOnly ? "Saved locations" : "Locations"}
                </Text>
                <Text style={{ color: colors.primary, fontWeight: "600" }}>
                  {countries.length}
                </Text>
              </View>
            </View>
          }
          data={countries}
          keyExtractor={(item) => item.key}
          contentContainerStyle={[
            styles.listContent,
            {
              paddingBottom: insets.bottom + 96,
              paddingTop: 4,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const hasSelectedInCountry = item.servers.some(
              (s) => s.id === selectedServer?.id,
            );
            return (
              <Card
                mode="contained"
                style={[
                  styles.countryCard,
                  {
                    backgroundColor: colors.background,
                    borderBottomColor: colors.border,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <View style={styles.countryRow}>
                  <Pressable
                    onPress={() => connectAndReturn(item.bestServer)}
                    android_ripple={{ color: colors.primary + "1F" }}
                    style={styles.countryTapArea}
                    accessibilityRole="button"
                    accessibilityLabel={`Connect to fastest server in ${item.countryName}, ${item.servers.length} servers, best ping ${item.minPing} milliseconds`}
                  >
                    <View
                      style={{
                        padding: 9,
                        backgroundColor: colors.card,
                        borderRadius: 15,
                      }}
                    >
                      {item.isCustom ? (
                        <Ionicons
                          name="document-outline"
                          size={25}
                          color={colors.primary}
                        />
                      ) : (
                        <CountryFlag
                          code={item.countryCode}
                          width={26}
                          height={26}
                          borderRadius={13}
                        />
                      )}
                    </View>
                    <View style={styles.countryInfo}>
                      <View style={styles.countryTitleRow}>
                        <Text
                          variant="titleMedium"
                          style={{
                            flexShrink: 1,
                            color: hasSelectedInCountry
                              ? colors.primary
                              : colors.foreground,
                            fontWeight: hasSelectedInCountry ? "700" : "600",
                          }}
                          numberOfLines={1}
                        >
                          {item.countryName}
                        </Text>
                        {hasSelectedInCountry && (
                          <View
                            style={[
                              styles.activeDot,
                              { backgroundColor: colors.primary },
                            ]}
                          />
                        )}
                      </View>
                      <Text
                        variant="bodySmall"
                        style={{ color: colors.mutedForeground, marginTop: 1 }}
                        numberOfLines={1}
                      >
                        {item.servers.length}{" "}
                        {item.servers.length === 1 ? "server" : "servers"}
                        {!item.isCustom
                          ? ` Â· best ${item.bestServer.speedMbps} Mbps`
                          : ""}
                      </Text>
                    </View>
                    {width >= 390 && !narrow && !item.isCustom && (
                      <PingBadge ping={item.minPing} colors={colors} />
                    )}
                  </Pressable>

                  <FavoriteStarButton
                    isFavorite={!!favoriteIds?.includes(item.bestServer.id)}
                    disabled={!favoriteIds}
                    label={"Favorite " + item.bestServer.hostName}
                    onToggle={() => toggleFavorite(item.bestServer.id)}
                  />

                  <IconButton
                    icon="chevron-right"
                    size={20}
                    iconColor={
                      hasSelectedInCountry
                        ? colors.primary
                        : colors.mutedForeground
                    }
                    onPress={() => openCountrySheet(item.key)}
                    accessibilityLabel={`Browse ${item.servers.length} servers in ${item.countryName}`}
                    style={styles.chevronBtn}
                  />
                </View>
              </Card>
            );
          }}
          ListEmptyComponent={() =>
            showSkeleton ? (
              <CountrySkeletonList colors={colors} />
            ) : (
              <View style={styles.emptyContainer}>
                <Ionicons
                  name="search-outline"
                  size={34}
                  color={colors.mutedForeground}
                  style={{ marginBottom: 12 }}
                />
                <Text
                  variant="titleMedium"
                  style={{ color: colors.foreground, textAlign: "center" }}
                >
                  {favoritesOnly
                    ? "No favorite servers yet"
                    : "No countries match your search"}
                </Text>
                <Text
                  variant="bodyMedium"
                  style={{
                    color: colors.mutedForeground,
                    textAlign: "center",
                    marginTop: 6,
                    marginBottom: 16,
                  }}
                >
                  {favoritesOnly
                    ? "Open any country and tap the star on a server to save it here."
                    : "Try searching for a different country or clear the search text."}
                </Text>
                {serverSearchQuery.length > 0 && (
                  <Button
                    mode="contained-tonal"
                    onPress={() => setServerSearchQuery("")}
                  >
                    Clear search
                  </Button>
                )}
              </View>
            )
          }
        />
      )}

      <BottomSheetModal
        ref={sheetRef}
        snapPoints={snapPoints}
        enableDynamicSizing={false}
        enablePanDownToClose
        onDismiss={() => { setActiveCountryKey(null); setEditing(null); }}
        backdropComponent={renderBackdrop}
        backgroundStyle={{
          backgroundColor: colors.card,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
        }}
        handleIndicatorStyle={{
          backgroundColor: colors.border,
          width: 48,
          height: 4,
        }}
      >
        {activeCountry && (
          <View style={styles.sheetRoot}>
            <View style={styles.sheetHeader}>
              <View style={styles.sheetHeaderLeft}>
                <CountryFlag
                  code={activeCountry.countryCode}
                  width={30}
                  height={20}
                  borderRadius={4}
                />
                <View style={{ flex: 1 }}>
                  <Text
                    variant="titleMedium"
                    style={{ color: colors.foreground, fontWeight: "700" }}
                    numberOfLines={1}
                  >
                    {activeCountry.countryName}
                  </Text>
                  <Text
                    variant="bodySmall"
                    style={{ color: colors.mutedForeground }}
                  >
                    {activeCountry.servers.length}{" "}
                    {activeCountry.servers.length === 1 ? "server" : "servers"}{" "}
                    available
                  </Text>
                </View>
              </View>
              <IconButton
                icon="chevron-down"
                size={22}
                iconColor={colors.foreground}
                onPress={() => sheetRef.current?.dismiss()}
                accessibilityLabel="Close country servers"
                style={{ backgroundColor: colors.secondary }}
              />
            </View>
            <Divider />

            {editing && (
              <View style={{ padding: 16, gap: 8 }}>
                <BottomSheetTextInput
                  accessibilityLabel="Profile name"
                  value={profileName}
                  onChangeText={setProfileName}
                  maxLength={80}
                  style={{ color: colors.foreground, padding: 12, borderWidth: 1, borderColor: colors.mutedForeground, borderRadius: 12 }}
                />
                <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                  <Button disabled={saving || !profileName.trim()} onPress={() => void editProfile(editing, false)}>Save</Button>
                  <Button disabled={saving} onPress={() => setEditing(null)}>Cancel</Button>
                  <Button disabled={saving} onPress={() => Alert.alert(
                    "Delete profile?", "Remove " + editing.hostName + " from this device?",
                    [{ text: "Cancel", style: "cancel" },
                     { text: "Delete", style: "destructive", onPress: () => void editProfile(editing, true) }],
                  )}>Delete</Button>
                </View>
              </View>
            )}
            <BottomSheetFlatList
              data={activeCountry.servers}
              keyExtractor={(srv: VPNServer) => srv.id}
              contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
              showsVerticalScrollIndicator={false}
              ItemSeparatorComponent={() => <Divider />}
              renderItem={({ item: srv }: { item: VPNServer }) => {
                const isSelected = selectedServer?.id === srv.id;
                const isFav = favoriteIds?.includes(srv.id) ?? false;
                const label = srv.custom ? srv.hostName : srv.hostName
                  ? srv.hostName.split(".")[0].toUpperCase()
                  : srv.ip;

                return (
                  <View
                    style={[
                      styles.subServerRow,
                      isSelected
                        ? [
                            styles.subServerRowSelected,
                            { backgroundColor: colors.activeCardBg },
                          ]
                        : null,
                    ]}
                  >
                    <Pressable
                      onPress={() => connectAndReturn(srv)}
                      android_ripple={{ color: colors.primary + "1F" }}
                      style={styles.subServerTap}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={`Connect to ${label}, ${srv.speedMbps} Mbps, ping ${srv.ping} ms`}
                    >
                      <View style={styles.subServerInfo}>
                        <Text
                          variant="bodyLarge"
                          style={{
                            color: isSelected
                              ? colors.primary
                              : colors.foreground,
                            fontWeight: isSelected ? "700" : "600",
                          }}
                          numberOfLines={1}
                        >
                          {srv.custom ? srv.hostName : label}
                        </Text>
                        {srv.custom ? (
                          <Text
                            variant="bodySmall"
                            style={{
                              color: colors.mutedForeground,
                              marginTop: 2,
                            }}
                            numberOfLines={1}
                          >
                            {srv.ip}
                          </Text>
                        ) : (
                          <View style={styles.subServerMetaRow}>
                            <View style={styles.metaItem}>
                              <Ionicons
                                name="swap-vertical"
                                size={13}
                                color={colors.mutedForeground}
                              />
                              <Text
                                variant="bodySmall"
                                style={{ color: colors.mutedForeground }}
                              >
                                {srv.speedMbps} Mbps
                              </Text>
                            </View>
                            <View style={styles.metaItem}>
                              <Ionicons
                                name="people-outline"
                                size={13}
                                color={colors.mutedForeground}
                              />
                              <Text
                                variant="bodySmall"
                                style={{ color: colors.mutedForeground }}
                              >
                                {srv.sessions}
                              </Text>
                            </View>
                          </View>
                        )}
                      </View>
                      <View style={styles.subServerRight}>
                        {!srv.custom && (
                          <PingBadge ping={srv.ping} colors={colors} />
                        )}
                        {isSelected && (
                          <Ionicons
                            name="checkmark-circle"
                            size={20}
                            color={colors.primary}
                          />
                        )}
                      </View>
                    </Pressable>

                    {srv.custom && (
                      <IconButton
                        icon="pencil-outline"
                        accessibilityLabel={"Edit " + srv.hostName}
                        disabled={saving}
                        onPress={() => { setEditing(srv); setProfileName(srv.hostName); }}
                      />
                    )}
                    <FavoriteStarButton
                      isFavorite={isFav}
                      disabled={!favoriteIds}
                      label={`${isFav ? "Remove favorite" : "Add favorite"}: ${srv.hostName || srv.ip}`}
                      onToggle={() => toggleFavorite(srv.id)}
                    />
                  </View>
                );
              }}
            />
          </View>
        )}
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerArea: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    gap: 12,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  titleLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  backButton: {
    marginLeft: -8,
  },
  refreshLoader: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  errorCard: {
    borderRadius: 16,
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  searchBar: {
    borderRadius: 26,
    minHeight: 52,
    justifyContent: "center",
  },
  searchInput: {
    minHeight: 0,
    paddingVertical: 0,
    fontSize: 15,
    textAlignVertical: "center",
  },
  listContent: {
    paddingHorizontal: 20,
    gap: 0,
  },
  tile: {
    flexGrow: 1,
    padding: 15,
    borderRadius: 23,
    gap: 12,
    justifyContent: "space-between",
  },
  tileRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  countryCard: {
    borderRadius: 0,
    overflow: "hidden",
  },
  countryRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  countryTapArea: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingLeft: 0,
    paddingRight: 3,
    gap: 10,
    minHeight: 68,
  },
  countryInfo: {
    flex: 1,
  },
  countryTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },

  chevronBtn: {
    minWidth: 48,
    height: 64,
    margin: 0,
    borderRadius: 0,
  },
  pingBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  pingText: {
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  emptyContainer: {
    alignItems: "center",
    paddingVertical: 56,
    paddingHorizontal: 24,
  },
  sheetRoot: {
    flex: 1,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  sheetHeaderLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginRight: 8,
  },
  subServerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 8,
    minHeight: 62,
  },
  subServerRowSelected: {
    marginHorizontal: 10,
    marginVertical: 4,
    borderRadius: 16,
  },
  subServerTap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingLeft: 16,
    paddingRight: 8,
    gap: 10,
  },
  subServerInfo: {
    flex: 1,
  },
  subServerMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 3,
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  skeletonList: {
    gap: 12,
  },
  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 18,
    gap: 14,
    minHeight: 68,
  },
  skeletonFlag: {
    width: 32,
    height: 22,
    borderRadius: 4,
  },
  skeletonTextCol: {
    flex: 1,
    gap: 7,
  },
  skeletonTitle: {
    width: "48%",
    height: 15,
    borderRadius: 6,
  },
  skeletonSub: {
    width: "34%",
    height: 11,
    borderRadius: 5,
  },
  skeletonPill: {
    width: 54,
    height: 26,
    borderRadius: 12,
  },
  subServerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  starButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
});
