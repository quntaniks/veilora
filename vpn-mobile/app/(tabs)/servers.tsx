import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CountryFlag } from "@/components/CountryFlag";
import { VPNServer, useVPN } from "@/context/VPNContext";
import { useColors } from "@/hooks/useColors";

function PingBadge({
  ping,
  colors,
}: {
  ping: number;
  colors: ReturnType<typeof import("@/hooks/useColors").useColors>;
}) {
  const color =
    ping < 80
      ? colors.connected
      : ping < 180
      ? colors.connecting
      : colors.disconnected;

  return (
    <View style={[styles.pingBadge, { backgroundColor: color + "18" }]}>
      <Text style={[styles.pingText, { color }]}>{ping} ms</Text>
    </View>
  );
}

function ServerRow({
  server,
  isSelected,
  onPress,
  colors,
}: {
  server: VPNServer;
  isSelected: boolean;
  onPress: () => void;
  colors: ReturnType<typeof import("@/hooks/useColors").useColors>;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={isSelected ? { selected: true } : {}}
      accessibilityLabel={server.custom ? `Custom server, ${server.hostName}` : `${server.countryLong}, ${server.operator || server.hostName}, ping ${server.ping} milliseconds, speed ${server.speedMbps} megabits per second.${
        isSelected ? " Currently selected." : ""
      }`}
      style={({ pressed }) => [
        styles.serverRow,
        { flex: 1 },
        {
          backgroundColor: isSelected ? colors.primary + "12" : colors.card,
          opacity: pressed ? 0.65 : 1,
        },
      ]}
    >
      <CountryFlag
        code={server.countryShort}
        width={32}
        height={22}
        borderRadius={4}
      />

      <View style={styles.serverInfo}>
        <Text
          style={[styles.countryName, { color: colors.foreground }]}
          numberOfLines={1}
        >
          {server.custom ? server.hostName : server.countryLong}
        </Text>
        <Text
          style={[styles.operatorDetail, { color: colors.mutedForeground }]}
          numberOfLines={1}
        >
          {server.hostName ? server.hostName.split(".")[0].toUpperCase() : server.ip} · {server.speedMbps} Mbps
        </Text>
      </View>

      <View style={styles.serverRight}>
        {!server.custom && <PingBadge ping={server.ping} colors={colors} />}
        {isSelected ? (
          <Feather
            name="check"
            size={18}
            color={colors.primary}
            style={styles.checkIcon}
          />
        ) : (
          <View style={styles.checkPlaceholder} />
        )}
      </View>
    </Pressable>
  );
}

export default function ServersScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ returnTo?: string }>();
  const isPickerMode = params?.returnTo === "vpn";
  const { width: windowWidth } = useWindowDimensions();

  const {
    servers,
    availableCountries,
    loadingServers,
    serverRefreshError,
    selectedServer,
    selectServer,
    addCustomServer,
    refreshServers,
    serverSearchQuery,
    setServerSearchQuery,
  } = useVPN();

  const serverList = useRef<FlatList<VPNServer>>(null);
  const [favoriteIds, setFavoriteIds] = useState<string[] | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem("@vpn/favorite_server_ids")
      .then((value) => {
        const ids: unknown = value ? JSON.parse(value) : [];
        setFavoriteIds(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []);
      })
      .catch(() => setFavoriteIds([]));
  }, []);

  useEffect(() => {
    if (favoriteIds) {
      AsyncStorage.setItem("@vpn/favorite_server_ids", JSON.stringify(favoriteIds)).catch(() => {});
    }
  }, [favoriteIds]);

  const [countryFilter, setCountryFilter] = useState<string | null>(null);
  const [countryPickerVisible, setCountryPickerVisible] = useState(false);
  const [countrySearchText, setCountrySearchText] = useState("");
  const [importing, setImporting] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showSub = Keyboard.addListener("keyboardDidShow", () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener("keyboardDidHide", () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Handle Android Back: dismiss keyboard first, or return to VPN if in picker mode
  useEffect(() => {
    const onBackPress = () => {
      if (keyboardVisible) {
        Keyboard.dismiss();
        return true;
      }
      if (isPickerMode) {
        router.back();
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener("hardwareBackPress", onBackPress);
    return () => sub.remove();
  }, [keyboardVisible, isPickerMode, router]);

  const filtered = useMemo(() => {
    const query = serverSearchQuery.trim().toLowerCase();
    return servers.filter((server) => {
      if (favoritesOnly && !favoriteIds?.includes(server.id)) return false;
      if (countryFilter && server.countryShort.toUpperCase() !== countryFilter) return false;
      return !query || [
        server.countryLong,
        server.countryShort,
        server.operator,
        server.hostName,
        server.ip,
      ].some((value) => value.toLowerCase().includes(query));
    });
  }, [servers, serverSearchQuery, countryFilter, favoritesOnly, favoriteIds]);

  const handleSelect = (server: VPNServer) => {
    Haptics.selectionAsync();
    selectServer(server);
    if (isPickerMode) {
      // Return to VPN home screen with choice ready
      router.back();
    }
  };

  // Filter countries for modal search
  const filteredCountries = useMemo(() => {
    if (!countrySearchText.trim()) return availableCountries;
    const q = countrySearchText.trim().toLowerCase();
    return availableCountries.filter(
      (c) =>
        c.countryName.toLowerCase().includes(q) ||
        c.countryCode.toLowerCase().includes(q)
    );
  }, [availableCountries, countrySearchText]);

  const openCountryPicker = () => {
    setCountrySearchText("");
    setCountryPickerVisible(true);
  };

  const countryFilterName = availableCountries.find((country) => country.countryCode === countryFilter)?.countryName;

  const handleCountrySelect = (code: string | null) => {
    setCountryFilter(code);
    setCountryPickerVisible(false);
    Keyboard.dismiss();
    serverList.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const importProfile = async () => {
    setImporting(true);
    let cachedFile: string | undefined;
    try {
      const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (result.canceled) return;
      const file = result.assets[0];
      cachedFile = file.uri;
      const info = await FileSystem.getInfoAsync(file.uri);
      if (!/\.ovpn$/i.test(file.name) || !info.exists || info.isDirectory || info.size > 256 * 1024) {
        throw new Error("Choose an .ovpn file no larger than 256 KB.");
      }
      const profile = await FileSystem.readAsStringAsync(file.uri);
      const remote = /^\s*remote\s+([^\s#;"']+)/im.exec(profile)?.[1];
      if (!remote || !/^\s*<ca>\s*$/im.test(profile)) {
        throw new Error("Use a self-contained profile with an inline CA certificate and a remote server.");
      }
      if (/^\s*auth-user-pass(?:\s|$)/im.test(profile)) {
        throw new Error("This importer supports profiles that do not require a username or password.");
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
      handleCountrySelect(null);
      setServerSearchQuery("");
    } catch (error) {
      Alert.alert("Could not add server", error instanceof Error ? error.message : "Try again.");
    } finally {
      if (cachedFile?.startsWith(FileSystem.cacheDirectory ?? "file://unavailable/")) {
        await FileSystem.deleteAsync(cachedFile, { idempotent: true }).catch(() => {});
      }
      setImporting(false);
    }
  };

  const topInset = Platform.OS === "web" ? 24 : insets.top;
  const bottomInset = Platform.OS === "web" ? 32 : insets.bottom;

  const isTablet = windowWidth >= 600;
  const containerStyle = isTablet
    ? { maxWidth: 540, alignSelf: "center" as const, width: "100%" as const }
    : {};

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.headerArea, containerStyle, { paddingTop: topInset + 12 }]}>
        <View style={styles.titleRow}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
            {isPickerMode && (
              <Pressable
                onPress={() => router.back()}
                style={styles.backButton}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Go back to VPN"
              >
                <Feather name="arrow-left" size={22} color={colors.foreground} />
              </Pressable>
            )}
            <View>
              <Text style={[styles.largeTitle, { color: colors.foreground }]}>
                {isPickerMode ? "Select Server" : "Servers"}
              </Text>
              <Text style={[styles.subheadline, { color: colors.mutedForeground }]}>
                {loadingServers
                  ? "Refreshing server list..."
                  : `${filtered.length} ${filtered.length === 1 ? "server" : "servers"} available`}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              refreshServers();
            }}
            disabled={loadingServers}
            style={({ pressed }) => [
              styles.refreshButton,
              { opacity: pressed ? 0.6 : 1 },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Refresh server list"
          >
            {loadingServers ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Feather name="refresh-cw" size={18} color={colors.primary} />
            )}
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Pressable
            onPress={importProfile}
            disabled={importing}
            accessibilityRole="button"
            style={[styles.countryTogglePill, { alignSelf: "flex-start", borderColor: colors.border }]}
          >
            <Feather name="plus" size={18} color={colors.primary} />
            <Text style={{ color: colors.foreground }}>{importing ? "Importing profile�" : "Add server"}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setFavoritesOnly((current) => !current);
              serverList.current?.scrollToOffset({ offset: 0, animated: false });
            }}
            accessibilityRole="togglebutton"
            accessibilityState={{ checked: favoritesOnly }}
            style={[styles.countryTogglePill, { borderColor: colors.border, backgroundColor: favoritesOnly ? colors.primary + "18" : colors.card }]}
          >
            <Feather name="star" size={18} color={colors.primary} />
            <Text style={{ color: colors.foreground }}>Favorites</Text>
          </Pressable>
        </View>

        {/* Refresh Error Banner */}
        {serverRefreshError && (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: colors.connecting + "15", borderColor: colors.connecting + "40" },
            ]}
          >
            <Feather name="alert-triangle" size={16} color={colors.connecting} />
            <Text style={[styles.errorText, { color: colors.foreground }]}>
              {serverRefreshError}
            </Text>
            <Pressable
              onPress={refreshServers}
              style={[styles.retryButton, { backgroundColor: colors.connecting }]}
            >
              <Text style={styles.retryButtonText}>Retry</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.countryToggleRowContainer}>
          <ScrollView
            horizontal={true}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.countryToggleRow}
          >
            {availableCountries.slice(0, 7).map((c) => {
              const isSelected = countryFilter === c.countryCode;
              return (
                <Pressable
                  key={c.countryCode}
                  onPress={() => {
                    Haptics.selectionAsync();
                    handleCountrySelect(c.countryCode);
                  }}
                  style={[
                    styles.countryTogglePill,
                    {
                      backgroundColor: isSelected ? colors.primary : colors.card,
                      borderColor: isSelected ? colors.primary : colors.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`Filter servers by ${c.countryName}`}
                >
                  <CountryFlag code={c.countryCode} width={18} height={12} borderRadius={2} />
                  <Text
                    style={[
                      styles.countryTogglePillText,
                      {
                        color: isSelected ? colors.primaryForeground : colors.foreground,
                        fontFamily: isSelected ? "Inter_600SemiBold" : "Inter_500Medium",
                      },
                    ]}
                  >
                    {c.countryName}
                  </Text>
                </Pressable>
              );
            })}

            <Pressable
              onPress={openCountryPicker}
              style={[
                styles.countryTogglePill,
                styles.moreCountriesPill,
                { backgroundColor: colors.secondary, borderColor: colors.border },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Browse country filters"
            >
              <Feather name="globe" size={13} color={colors.primary} />
              <Text style={[styles.countryTogglePillText, { color: colors.foreground, fontFamily: "Inter_600SemiBold" }]}>
                Browse countries ({availableCountries.length})
              </Text>
            </Pressable>
          </ScrollView>
        </View>

        {countryFilter && (
          <Pressable
            onPress={() => handleCountrySelect(null)}
            accessibilityRole="button"
            accessibilityLabel={`Clear country filter: ${countryFilterName ?? countryFilter}`}
            style={[styles.countryTogglePill, { borderColor: colors.border, marginBottom: 8, alignSelf: "flex-start", maxWidth: "100%" }]}
          >
            <Text style={{ flexShrink: 1, color: colors.foreground }}>
              {countryFilterName ?? countryFilter} � Show all servers
            </Text>
            <Feather name="x" size={16} color={colors.foreground} />
          </Pressable>
        )}

        {/* Persistent Search Bar */}
        <View style={[styles.searchBar, { backgroundColor: colors.secondary }]}>
          <Feather name="search" size={16} color={colors.mutedForeground} />
          <TextInput
            value={serverSearchQuery}
            onChangeText={setServerSearchQuery}
            placeholder="Search by country, operator, or IP..."
            placeholderTextColor={colors.mutedForeground}
            style={[styles.searchInput, { color: colors.foreground }]}
            clearButtonMode="while-editing"
            autoCorrect={false}
            accessibilityLabel="Search servers"
          />
          {serverSearchQuery.length > 0 && (
            <Pressable
              onPress={() => setServerSearchQuery("")}
              hitSlop={10}
              accessibilityLabel="Clear search text"
            >
              <Feather name="x" size={16} color={colors.mutedForeground} />
            </Pressable>
          )}
        </View>
      </View>

      {/* Server List */}
      <FlatList
        ref={serverList}
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          containerStyle,
          {
            paddingBottom: bottomInset + 84,
            paddingTop: 4,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => (
          <View
            style={[
              styles.rowSeparator,
              { backgroundColor: colors.border },
            ]}
          />
        )}
        renderItem={({ item, index }) => {
          const isSelected = selectedServer?.id === item.id;
          const isFavorite = favoriteIds?.includes(item.id) ?? false;
          const isFirst = index === 0;
          const isLast = index === filtered.length - 1;

          return (
            <View
              style={[
                styles.itemWrapper,
                isFirst && styles.firstItem,
                isLast && styles.lastItem,
                { backgroundColor: colors.card, flexDirection: "row", alignItems: "center" },
              ]}
            >
              <ServerRow
                server={item}
                isSelected={isSelected}
                onPress={() => handleSelect(item)}
                colors={colors}
              />
              <Pressable
                onPress={() => setFavoriteIds((ids) => {
                  if (!ids) return ids;
                  return ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id];
                })}
                disabled={!favoriteIds}
                accessibilityRole="togglebutton"
                accessibilityState={{ checked: isFavorite, disabled: !favoriteIds }}
                accessibilityLabel={`${isFavorite ? "Remove favorite" : "Add favorite"}: ${item.hostName || item.ip}`}
                style={{ minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" }}
              >
                <Text style={{ fontSize: 23, color: isFavorite ? colors.primary : colors.mutedForeground }}>
                  {isFavorite ? "\u2605" : "\u2606"}
                </Text>
              </Pressable>
            </View>
          );
        }}
        ListEmptyComponent={() => (
          <View style={styles.emptyContainer}>
            <Feather name="search" size={36} color={colors.mutedForeground} style={{ marginBottom: 12 }} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              {favoritesOnly ? "No favorites match this list" : "No servers match your search"}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
              {favoritesOnly ? "Star a server to save it. Provider favorites appear when available." : "Try searching for a different country name or clear the filter."}
            </Text>
            {serverSearchQuery.length > 0 && (
              <Pressable
                onPress={() => setServerSearchQuery("")}
                style={[styles.clearSearchButton, { backgroundColor: colors.secondary }]}
              >
                <Text style={[styles.clearSearchText, { color: colors.foreground }]}>
                  Clear search
                </Text>
              </Pressable>
            )}
          </View>
        )}
      />
      {/* DYNAMIC COUNTRY PICKER MODAL */}
      <Modal
        visible={countryPickerVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setCountryPickerVisible(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setCountryPickerVisible(false)}
        >
          <View
            style={[
              styles.countryModalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onStartShouldSetResponder={() => true}
          >
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                  Filter by country
                </Text>
                <Text style={[styles.modalSubtitle, { color: colors.mutedForeground }]}>
                  {availableCountries.length} countries available
                </Text>
              </View>
              <Pressable
                onPress={() => setCountryPickerVisible(false)}
                hitSlop={12}
                accessibilityLabel="Close country selector"
              >
                <Feather name="x" size={20} color={colors.mutedForeground} />
              </Pressable>
            </View>

            {/* Search Country Input */}
            <View style={[styles.modalSearchBar, { backgroundColor: colors.secondary }]}>
              <Feather name="search" size={15} color={colors.mutedForeground} />
              <TextInput
                value={countrySearchText}
                onChangeText={setCountrySearchText}
                placeholder="Search countries..."
                placeholderTextColor={colors.mutedForeground}
                style={[styles.modalSearchInput, { color: colors.foreground }]}
                clearButtonMode="while-editing"
                autoCorrect={false}
              />
              {countrySearchText.length > 0 && (
                <Pressable onPress={() => setCountrySearchText("")} hitSlop={8}>
                  <Feather name="x" size={14} color={colors.mutedForeground} />
                </Pressable>
              )}
            </View>

            {/* Country List */}
            <FlatList
              data={filteredCountries}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <View style={{ padding: 16 }}>
                  <Text style={{ color: colors.foreground }}>
                    {loadingServers ? "Loading countries�" : countrySearchText.trim() ? "No matching countries" : serverRefreshError || "No countries available"}
                  </Text>
                  {!loadingServers && !availableCountries.length && (
                    <Pressable accessibilityRole="button" onPress={refreshServers} style={{ minHeight: 48, justifyContent: "center" }}>
                      <Text style={{ color: colors.primary }}>Retry</Text>
                    </Pressable>
                  )}
                </View>
              }
              keyExtractor={(item) => item.countryCode}
              style={{ maxHeight: 340 }}
              showsVerticalScrollIndicator={false}
              ItemSeparatorComponent={() => (
                <View style={[styles.modalListDivider, { backgroundColor: colors.border }]} />
              )}
              renderItem={({ item }) => {
                const isSelected = countryFilter === item.countryCode;
                return (
                  <Pressable
                    onPress={() => {
                      Haptics.selectionAsync();
                      handleCountrySelect(item.countryCode);
                    }}
                    style={({ pressed }) => [
                      styles.countryItemRow,
                      {
                        backgroundColor: isSelected ? colors.primary + "12" : "transparent",
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`${item.countryName}, ${item.serverCount} servers available`}
                  >
                    <CountryFlag code={item.countryCode} width={30} height={20} borderRadius={3} />
                    <View style={styles.countryItemTextCol}>
                      <Text style={[styles.countryItemName, { color: colors.foreground }]}>
                        {item.countryName}
                      </Text>
                      <Text style={[styles.countryItemDetail, { color: colors.mutedForeground }]}>
                        {item.serverCount} {item.serverCount === 1 ? "server" : "servers"} · best ping {item.minPing} ms
                      </Text>
                    </View>
                    {isSelected && (
                      <Feather name="check" size={18} color={colors.primary} />
                    )}
                  </Pressable>
                );
              }}
            />

          </View>
        </Pressable>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  countryToggleRowContainer: {
    marginBottom: 10,
  },
  countryToggleRow: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 2,
  },
  countryTogglePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  moreCountriesPill: {
    borderStyle: "dashed",
  },
  countryTogglePillText: {
    fontSize: 13,
    letterSpacing: -0.1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
    padding: 16,
  },
  countryModalCard: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    maxHeight: "80%",
  },
  modalHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: "Inter_700Bold",
  },
  modalSubtitle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  modalSearchBar: {
    flexDirection: "row",
    alignItems: "center",
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
    gap: 8,
    marginBottom: 10,
  },
  modalSearchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  modalListDivider: {
    height: StyleSheet.hairlineWidth,
    width: "100%",
  },
  countryItemRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 8,
    minHeight: 48,
  },
  countryItemTextCol: {
    flex: 1,
    marginLeft: 12,
    gap: 2,
  },
  countryItemName: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  countryItemDetail: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },

  container: {
    flex: 1,
  },
  headerArea: {
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  backButton: {
    paddingRight: 6,
    paddingVertical: 4,
    minHeight: 48,
    justifyContent: "center",
  },
  largeTitle: {
    fontSize: 28,
    fontFamily: "Inter_700Bold",
    letterSpacing: -0.4,
    lineHeight: 34,
  },
  subheadline: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    marginTop: 2,
  },
  refreshButton: {
    padding: 8,
    minHeight: 48,
    minWidth: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  retryButton: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  retryButtonText: {
    color: "#ffffff",
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
  },
  searchBar: {
    height: 40,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    paddingVertical: 0,
  },
  listContent: {
    paddingHorizontal: 16,
  },
  itemWrapper: {
    overflow: "hidden",
  },
  firstItem: {
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  lastItem: {
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
  },
  serverRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 52,
  },
  serverInfo: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
    gap: 2,
  },
  countryName: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  operatorDetail: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  serverRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  pingBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  pingText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    fontVariant: ["tabular-nums"],
  },
  checkIcon: {
    marginLeft: 2,
  },
  checkPlaceholder: {
    width: 20,
  },
  rowSeparator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 58,
  },
  emptyContainer: {
    paddingTop: 60,
    alignItems: "center",
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    marginBottom: 4,
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    marginBottom: 16,
    lineHeight: 18,
  },
  clearSearchButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    minHeight: 48,
    justifyContent: "center",
  },
  clearSearchText: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
});
