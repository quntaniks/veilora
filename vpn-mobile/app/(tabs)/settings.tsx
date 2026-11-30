import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useBlocker } from "@/context/BlockerContext";
import { VPNProtocol, useVPN } from "@/context/VPNContext";
import { useColors } from "@/hooks/useColors";

const PROTOCOLS: { value: VPNProtocol; label: string; desc: string }[] = [
  {
    value: "auto",
    label: "OpenVPN (Server Profile)",
    desc: "Use the UDP or TCP port advertised by the selected server",
  },
  {
    value: "openvpn-udp",
    label: "OpenVPN UDP",
    desc: "Force UDP transport for optimal streaming & latency",
  },
  {
    value: "openvpn-tcp",
    label: "OpenVPN TCP",
    desc: "Force TCP transport to bypass restrictive firewalls",
  },
];

export default function SettingsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { settings, updateSettings, openVPNSettings } = useVPN();
  const { openDnsSettings } = useBlocker();

  const topInset = Platform.OS === "web" ? 24 : insets.top;
  const bottomInset = Platform.OS === "web" ? 32 : insets.bottom;

  const handleToggleCustomDns = () => {
    Haptics.selectionAsync();
    updateSettings({ customDns: !settings.customDns });
  };

  const handleSelectProtocol = (protocol: VPNProtocol) => {
    Haptics.selectionAsync();
    updateSettings({ protocol });
  };

  const isTablet = windowWidth >= 600;
  const containerStyle = isTablet
    ? { maxWidth: 540, alignSelf: "center" as const, width: "100%" as const }
    : {};

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.scrollContent,
        containerStyle,
        {
          paddingTop: topInset + 12,
          paddingBottom: bottomInset + 84,
        },
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.headerArea}>
        <Text style={[styles.largeTitle, { color: colors.foreground }]}>Settings</Text>
        <Text style={[styles.subheadline, { color: colors.mutedForeground }]}>
          Tunnel protocol, DNS resolvers, and Android system security
        </Text>
      </View>

      {/* 1. GROUPED SECTION: TRANSPORT & TUNNEL DNS */}
      <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        TRANSPORT & TUNNEL DNS
      </Text>
      <View
        style={[
          styles.groupedCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        {PROTOCOLS.map((p, index) => {
          const isSelected = settings.protocol === p.value;
          return (
            <React.Fragment key={p.value}>
              <Pressable
                onPress={() => handleSelectProtocol(p.value)}
                style={({ pressed }) => [
                  styles.protocolRow,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                accessibilityLabel={`${p.label}. ${p.desc}`}
              >
                <View style={styles.protocolInfo}>
                  <Text style={[styles.rowTitle, { color: colors.foreground }]}>
                    {p.label}
                  </Text>
                  <Text style={[styles.rowSubtitle, { color: colors.mutedForeground }]}>
                    {p.desc}
                  </Text>
                </View>
                {isSelected && (
                  <Feather name="check" size={19} color={colors.primary} />
                )}
              </Pressable>
              <View style={[styles.plainDivider, { backgroundColor: colors.border }]} />
            </React.Fragment>
          );
        })}

        {/* Custom Tunnel DNS Switch */}
        <View style={styles.settingRow}>
          <View
            style={[
              styles.iconBadge,
              { backgroundColor: settings.customDns ? colors.primary + "18" : colors.secondary },
            ]}
          >
            <Feather
              name="globe"
              size={17}
              color={settings.customDns ? colors.primary : colors.mutedForeground}
            />
          </View>
          <View style={styles.settingInfo}>
            <Text style={[styles.rowTitle, { color: colors.foreground }]}>
              Custom Tunnel DNS
            </Text>
            <Text style={[styles.rowSubtitle, { color: colors.mutedForeground }]}>
              Override server DNS pushed inside the VPN tunnel
            </Text>
          </View>
          <Switch
            value={settings.customDns}
            onValueChange={handleToggleCustomDns}
            trackColor={{ false: colors.secondary, true: colors.primary }}
            thumbColor="#ffffff"
            accessibilityLabel="Toggle custom tunnel DNS"
          />
        </View>

        {settings.customDns && (
          <>
            <View style={[styles.plainDivider, { backgroundColor: colors.border }]} />
            <View style={styles.inputRow}>
              <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>
                Resolver IP:
              </Text>
              <TextInput
                value={settings.dnsServer}
                onChangeText={(text) => updateSettings({ dnsServer: text })}
                placeholder="1.1.1.1"
                placeholderTextColor={colors.mutedForeground}
                keyboardType="numbers-and-punctuation"
                style={[
                  styles.dnsInput,
                  { color: colors.foreground, backgroundColor: colors.secondary },
                ]}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Custom DNS resolver IP address"
              />
            </View>
          </>
        )}
      </View>

      {/* 2. SYSTEM INTEGRATION (Controls that open Android Settings) */}
      <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        ANDROID SYSTEM INTEGRATION
      </Text>
      <View
        style={[
          styles.groupedCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            void openVPNSettings();
          }}
          style={({ pressed }) => [
            styles.settingRow,
            { opacity: pressed ? 0.7 : 1 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Open Android Always-On & Kill Switch settings"
          accessibilityHint="Opens Android system VPN settings"
        >
          <View style={[styles.iconBadge, { backgroundColor: colors.secondary }]}>
            <Feather name="lock" size={17} color={colors.primary} />
          </View>
          <View style={styles.settingInfo}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={[styles.rowTitle, { color: colors.foreground }]}>
                Always-On & Kill Switch
              </Text>
            </View>
            <Text style={[styles.rowSubtitle, { color: colors.mutedForeground }]}>
              Enable &ldquo;Block connections without VPN&rdquo; (Opens Android Settings)
            </Text>
          </View>
          <Feather name="external-link" size={16} color={colors.mutedForeground} />
        </Pressable>

        <View style={[styles.indentedDivider, { backgroundColor: colors.border }]} />

        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            void openDnsSettings();
          }}
          style={({ pressed }) => [
            styles.settingRow,
            { opacity: pressed ? 0.7 : 1 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Open Android System Private DNS settings"
          accessibilityHint="Opens Android system network settings"
        >
          <View style={[styles.iconBadge, { backgroundColor: colors.secondary }]}>
            <Feather name="shield" size={17} color={colors.primary} />
          </View>
          <View style={styles.settingInfo}>
            <Text style={[styles.rowTitle, { color: colors.foreground }]}>
              System Private DNS (DoT)
            </Text>
            <Text style={[styles.rowSubtitle, { color: colors.mutedForeground }]}>
              Manage device-wide encrypted DNS (Opens Android Settings)
            </Text>
          </View>
          <Feather name="external-link" size={16} color={colors.mutedForeground} />
        </Pressable>
      </View>

      {/* 3. ABOUT & RUNTIME */}
      <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        ABOUT & RUNTIME
      </Text>
      <View
        style={[
          styles.groupedCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutTitle, { color: colors.foreground }]}>
            Application Version
          </Text>
          <Text style={[styles.aboutValue, { color: colors.mutedForeground }]}>
            1.0.0 (Android)
          </Text>
        </View>
        <View style={[styles.plainDivider, { backgroundColor: colors.border }]} />
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutTitle, { color: colors.foreground }]}>
            VPN Engine
          </Text>
          <Text style={[styles.aboutValue, { color: colors.mutedForeground }]}>
            ics-openvpn v0.7.69 (OpenVPN 2.6)
          </Text>
        </View>
        <View style={[styles.plainDivider, { backgroundColor: colors.border }]} />
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutTitle, { color: colors.foreground }]}>
            Ad-Blocking Engine
          </Text>
          <Text style={[styles.aboutValue, { color: colors.mutedForeground }]}>
            Zen Reverse Domain Trie
          </Text>
        </View>
      </View>

      <Text style={[styles.footerFootnote, { color: colors.mutedForeground }]}>
        Veilora runs a local proxy-based ad blocker and OpenVPN client on Android. No traffic logs are ever stored or transmitted.
      </Text>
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
  headerArea: {
    marginBottom: 16,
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
    lineHeight: 18,
  },
  sectionHeader: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  groupedCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    marginBottom: 20,
  },
  protocolRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 52,
  },
  protocolInfo: {
    flex: 1,
    marginRight: 12,
  },
  rowTitle: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  rowSubtitle: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    marginTop: 2,
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 52,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  settingInfo: {
    flex: 1,
    marginLeft: 12,
    marginRight: 10,
    gap: 2,
  },
  indentedDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 60,
  },
  plainDivider: {
    height: StyleSheet.hairlineWidth,
    width: "100%",
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  inputLabel: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  dnsInput: {
    flex: 1,
    height: 40,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  aboutRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
  },
  aboutTitle: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  aboutValue: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  footerFootnote: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 16,
    paddingHorizontal: 16,
    marginBottom: 24,
  },
});
