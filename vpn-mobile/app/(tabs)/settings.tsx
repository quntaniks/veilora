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
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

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
    desc: "Force UDP transport when supported by the server",
  },
  {
    value: "openvpn-tcp",
    label: "OpenVPN TCP",
    desc: "Force TCP transport for restrictive networks",
  },
];

export default function SettingsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { settings, updateSettings, openVPNSettings } = useVPN();

  const topInset = Platform.OS === "web" ? 32 : insets.top;
  const bottomInset = Platform.OS === "web" ? 32 : insets.bottom;

  const handleToggleCustomDns = () => {
    Haptics.selectionAsync();
    updateSettings({ customDns: !settings.customDns });
  };

  const handleSelectProtocol = (protocol: VPNProtocol) => {
    Haptics.selectionAsync();
    updateSettings({ protocol });
  };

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
        <Text style={[styles.largeTitle, { color: colors.foreground }]}>Settings</Text>
        <Text style={[styles.subheadline, { color: colors.mutedForeground }]}>
          OpenVPN transport, DNS, and Android VPN controls
        </Text>
      </View>

      <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        SUPPORTED PROTOCOL
      </Text>
      <View style={[styles.groupedCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {PROTOCOLS.map((p, index) => {
          const isSelected = settings.protocol === p.value;
          const isLast = index === PROTOCOLS.length - 1;

          return (
            <React.Fragment key={p.value}>
              <Pressable
                onPress={() => handleSelectProtocol(p.value)}
                style={({ pressed }) => [
                  styles.protocolRow,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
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
              {!isLast && (
                <View
                  style={[
                    styles.plainDivider,
                    { backgroundColor: colors.border },
                  ]}
                />
              )}
            </React.Fragment>
          );
        })}
      </View>

      <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        TUNNEL & DNS
      </Text>
      <View style={[styles.groupedCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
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
              Override server-pushed DNS inside the Android VPN tunnel
            </Text>
          </View>
          <Switch
            value={settings.customDns}
            onValueChange={handleToggleCustomDns}
            trackColor={{ false: colors.secondary, true: colors.primary }}
            thumbColor="#ffffff"
          />
        </View>

        <View style={[styles.indentedDivider, { backgroundColor: colors.border }]} />

        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            void openVPNSettings();
          }}
          style={({ pressed }) => [
            styles.settingRow,
            { opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <View style={[styles.iconBadge, { backgroundColor: colors.secondary }]}>
            <Feather name="lock" size={17} color={colors.mutedForeground} />
          </View>
          <View style={styles.settingInfo}>
            <Text style={[styles.rowTitle, { color: colors.foreground }]}>
              Android Always-On & Kill Switch
            </Text>
            <Text style={[styles.rowSubtitle, { color: colors.mutedForeground }]}>
              Enable &ldquo;Block connections without VPN&rdquo; in Android system settings
            </Text>
          </View>
          <Feather name="external-link" size={17} color={colors.mutedForeground} />
        </Pressable>
      </View>

      {settings.customDns && (
        <>
          <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
            DNS RESOLVER ADDRESS
          </Text>
          <View style={[styles.groupedCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.inputRow}>
              <TextInput
                value={settings.dnsServer}
                onChangeText={(text) => updateSettings({ dnsServer: text })}
                placeholder="1.1.1.1"
                placeholderTextColor={colors.mutedForeground}
                keyboardType="numbers-and-punctuation"
                style={[
                  styles.dnsInput,
                  { color: colors.foreground },
                ]}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </View>
        </>
      )}

      <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        ABOUT
      </Text>
      <View style={[styles.groupedCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutTitle, { color: colors.foreground }]}>
            Application Version
          </Text>
          <Text style={[styles.aboutValue, { color: colors.mutedForeground }]}>
            1.0.0
          </Text>
        </View>
        <View style={[styles.plainDivider, { backgroundColor: colors.border }]} />
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutTitle, { color: colors.foreground }]}>
            Android VPN Engine
          </Text>
          <Text
            style={[styles.aboutValue, { color: colors.mutedForeground }]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            ics-openvpn v0.7.69 (OpenVPN 2.6.x)
          </Text>
        </View>
        <View style={[styles.plainDivider, { backgroundColor: colors.border }]} />
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutTitle, { color: colors.foreground }]}>
            Licenses
          </Text>
          <Text style={[styles.aboutValue, { color: colors.mutedForeground }]}>
            MIT + GPLv2 (OpenVPN)
          </Text>
        </View>
      </View>

      <Text style={[styles.footerFootnote, { color: colors.mutedForeground }]}>
        Veilora routes traffic through its bundled OpenVPN runtime via Android VpnService. Full third-party notices are bundled in assets/notices/.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerArea: {
    paddingHorizontal: 16,
    marginBottom: 16,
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
  sectionHeader: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    letterSpacing: -0.08,
    textTransform: "uppercase",
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  groupedCard: {
    marginHorizontal: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    marginBottom: 20,
  },
  protocolRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  protocolInfo: {
    flex: 1,
    marginRight: 12,
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  iconBadge: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  settingInfo: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  rowTitle: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: -0.32,
  },
  rowSubtitle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    marginTop: 2,
    letterSpacing: -0.08,
  },
  indentedDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 60,
  },
  plainDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  inputRow: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  dnsInput: {
    fontSize: 16,
    fontFamily: "Inter_500Medium",
    fontVariant: ["tabular-nums"],
    paddingVertical: 4,
  },
  aboutRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  aboutTitle: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: -0.32,
    flexShrink: 0,
  },
  aboutValue: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    flex: 1,
    textAlign: "right",
  },
  footerFootnote: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 18,
    paddingHorizontal: 20,
    textAlign: "center",
    marginTop: 4,
  },
});
