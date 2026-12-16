import { AppearanceContext } from "@/hooks/useColors";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import {
  Button,
  Card,
  Divider,
  List,
  SegmentedButtons,
  Text,
  TextInput,
} from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { OneUISwitch } from "@/components/OneUISwitch";
import { useBlocker } from "@/context/BlockerContext";
import { VPNProtocol, useVPN } from "@/context/VPNContext";
import { useColors } from "@/hooks/useColors";
import { UpdateCheckResult, checkForAppUpdate, currentVersion } from "@/services/updateChecker";

const PROTOCOLS: { value: VPNProtocol; label: string; fullLabel: string; desc: string }[] = [
  {
    value: "auto",
    label: "Auto",
    fullLabel: "OpenVPN (Server Profile)",
    desc: "Use the UDP or TCP port advertised by the selected server",
  },
  {
    value: "openvpn-udp",
    label: "UDP",
    fullLabel: "OpenVPN UDP",
    desc: "Force UDP transport for optimal streaming & latency",
  },
  {
    value: "openvpn-tcp",
    label: "TCP",
    fullLabel: "OpenVPN TCP",
    desc: "Force TCP transport to bypass restrictive firewalls",
  },
];

export default function SettingsScreen() {
  const colors = useColors();
  const appearance = React.useContext(AppearanceContext);
  const insets = useSafeAreaInsets();
  const { settings, updateSettings, openVPNSettings } = useVPN();
  const { openDnsSettings } = useBlocker();
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateStatusText, setUpdateStatusText] = useState("Current version " + currentVersion);

  const handleCheckUpdate = async () => {
    Haptics.selectionAsync();
    setCheckingUpdate(true);
    setUpdateStatusText("Checking for updates…");
    const result = await checkForAppUpdate();
    setCheckingUpdate(false);
    if (!result) {
      setUpdateStatusText("Could not reach the update service. Try again later.");
      return;
    }
    setUpdateInfo(result);
    if (result.noRelease) {
      setUpdateStatusText("No production Android release is available yet.");
      return;
    }
    setUpdateStatusText(
      result.updateAvailable
        ? `Veilora v${result.latestVersion} is available`
        : `You are on the latest version (v${result.currentVersion})`
    );
  };

  const activeProtocol = PROTOCOLS.find((p) => p.value === settings.protocol) ?? PROTOCOLS[0];

  return (
    <KeyboardAwareScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingTop: insets.top + 16,
          paddingBottom: 28,
        },
      ]}
      bottomOffset={24}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.headerArea}>
        <Text variant="headlineMedium" style={[styles.title, { color: colors.foreground }]}>
          Settings
        </Text>
      </View>

      <Text variant="labelMedium" style={[styles.sectionHeader,{color:colors.mutedForeground}]}>APPEARANCE</Text>
      <SegmentedButtons value={appearance.mode} onValueChange={v=>appearance.change(v as typeof appearance.mode)}
        buttons={[{value:"dark", label:"Dark"},{value:"light",label:"Light"},{value:"system",label:"System"}]}/>
      <Text variant="labelMedium" style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        TRANSPORT & TUNNEL DNS
      </Text>
      <Card mode="contained" style={[styles.card, { backgroundColor: colors.card }]}>
        <View style={styles.protocolBox}>
          <Text variant="titleSmall" style={{ color: colors.foreground, fontWeight: "600", marginBottom: 10 }}>
            {activeProtocol.fullLabel}
          </Text>
          <SegmentedButtons
            value={settings.protocol}
            onValueChange={(val) => {
              Haptics.selectionAsync();
              updateSettings({ protocol: val as VPNProtocol });
            }}
            buttons={PROTOCOLS.map((p) => ({ value: p.value, label: p.label }))}
          />
          <Text variant="bodySmall" style={{ color: colors.mutedForeground, marginTop: 8 }}>
            {activeProtocol.desc}
          </Text>
        </View>

        <Divider />

        <List.Item
          title="Custom Tunnel DNS"
          description="Override server DNS pushed inside the VPN tunnel"
          titleStyle={{ color: colors.foreground, fontWeight: "600" }}
          descriptionStyle={{ color: colors.mutedForeground }}
          left={(props) => <List.Icon {...props} icon="earth" color={settings.customDns ? colors.primary : colors.mutedForeground} />}
          right={() => (
            <OneUISwitch
              value={settings.customDns}
              onValueChange={() => {
                Haptics.selectionAsync();
                updateSettings({ customDns: !settings.customDns });
              }}
              accessibilityLabel="Custom Tunnel DNS"
            />
          )}
        />

        {settings.customDns && (
          <>
            <Divider />
            <View style={styles.inputBox}>
              <TextInput
                mode="outlined"
                label="Resolver IP"
                value={settings.dnsServer}
                onChangeText={(text) => updateSettings({ dnsServer: text })}
                placeholder="1.1.1.1"
                keyboardType="numbers-and-punctuation"
                autoCapitalize="none"
                autoCorrect={false}
                dense
              />
            </View>
          </>
        )}
      </Card>

      <Text variant="labelMedium" style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        ANDROID SYSTEM INTEGRATION
      </Text>
      <Card mode="contained" style={[styles.card, { backgroundColor: colors.card }]}>
        <List.Item
          title="Always-On & Kill Switch"
          description={'Enable "Block connections without VPN" (Android Settings)'}
          titleStyle={{ color: colors.foreground, fontWeight: "600" }}
          descriptionStyle={{ color: colors.mutedForeground }}
          left={(props) => <List.Icon {...props} icon="lock-outline" color={colors.primary} />}
          right={(props) => <List.Icon {...props} icon="open-in-new" color={colors.mutedForeground} />}
          onPress={() => {
            Haptics.selectionAsync();
            void openVPNSettings();
          }}
        />
        <Divider />
        <List.Item
          title="System Private DNS (DoT)"
          description="Manage device-wide encrypted DNS (Android Settings)"
          titleStyle={{ color: colors.foreground, fontWeight: "600" }}
          descriptionStyle={{ color: colors.mutedForeground }}
          left={(props) => <List.Icon {...props} icon="shield-outline" color={colors.primary} />}
          right={(props) => <List.Icon {...props} icon="open-in-new" color={colors.mutedForeground} />}
          onPress={() => {
            Haptics.selectionAsync();
            void openDnsSettings();
          }}
        />
      </Card>

      <Text variant="labelMedium" style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        SOFTWARE UPDATE
      </Text>
      <Card mode="contained" style={[styles.card, { backgroundColor: colors.card }]}>
        <List.Item
          title="App Updates"
          description={updateStatusText}
          titleStyle={{ color: colors.foreground, fontWeight: "600" }}
          descriptionStyle={{
            color: updateInfo?.updateAvailable ? colors.primary : colors.mutedForeground,
          }}
          left={(props) => (
            <List.Icon
              {...props}
              icon="update"
              color={updateInfo?.updateAvailable ? colors.primary : colors.mutedForeground}
            />
          )}
          right={() =>
            updateInfo?.updateAvailable ? (
              <Button
                mode="contained"
                compact
                onPress={() => void Linking.openURL(updateInfo.downloadUrl).catch(() => setUpdateStatusText("Unable to open download. Check your browser and retry."))}
                style={{ alignSelf: "center" }}
              >
                Download
              </Button>
            ) : (
              <Button
                mode="contained-tonal"
                compact
                loading={checkingUpdate}
                disabled={checkingUpdate}
                onPress={() => void handleCheckUpdate()}
                style={{ alignSelf: "center" }}
              >
                Check
              </Button>
            )
          }
        />
      </Card>

      <Text variant="labelMedium" style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        ABOUT & RUNTIME
      </Text>
      <Card mode="contained" style={[styles.card, { backgroundColor: colors.card }]}>
        <List.Item
          title="Application Version"
          titleStyle={{ color: colors.foreground, fontWeight: "600" }}
          right={() => <Text variant="bodyMedium" style={{ color: colors.mutedForeground, alignSelf: "center" }}>{currentVersion}</Text>}
        />
        <Divider />
        <List.Item
          title="VPN Engine"
          titleStyle={{ color: colors.foreground, fontWeight: "600" }}
          right={() => <Text variant="bodyMedium" style={{ color: colors.mutedForeground, alignSelf: "center" }}>ics-openvpn v0.7.69</Text>}
        />
        <Divider />
        <List.Item
          title="Ad-Blocking Engine"
          titleStyle={{ color: colors.foreground, fontWeight: "600" }}
          right={() => <Text variant="bodyMedium" style={{ color: colors.mutedForeground, alignSelf: "center" }}>Zen Reverse Trie</Text>}
        />
      </Card>

      <Text variant="bodySmall" style={[styles.footnote, { color: colors.mutedForeground }]}>
        Veilora runs a local proxy-based ad blocker and OpenVPN client on Android. No traffic logs are ever stored or transmitted.
      </Text>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
  },
  headerArea: {
    marginBottom: 18,
  },
  title: {
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  sectionHeader: {
    letterSpacing: 0.7,
    marginBottom: 8,
    marginLeft: 8,
  },
  card: {
    borderRadius: 24,
    marginBottom: 20,
    overflow: "hidden",
  },
  protocolBox: {
    padding: 18,
  },
  inputBox: {
    padding: 18,
  },
  footnote: {
    textAlign: "center",
    lineHeight: 18,
    paddingHorizontal: 12,
  },
});
