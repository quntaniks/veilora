import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { useColors } from "@/hooks/useColors";

function formatBandwidth(kb: number): string {
  if (kb < 1024) return `${kb} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

const CATEGORY_COLORS: Record<string, string> = {
  ads: "#f59e0b",
  trackers: "#8b5cf6",
  malware: "#ef4444",
  social: "#3b82f6",
  adult: "#ec4899",
};

export default function BlockerScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const {
    enabled,
    toggle,
    categories,
    toggleCategory,
    stats,
    customRules,
    addRule,
    toggleRule,
    deleteRule,
    activeRulesCount,
    resetStats,
    openDnsSettings,
    testProtection,
    dnsHost,
  } = useBlocker();

  const [ruleInput, setRuleInput] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [testingShield, setTestingShield] = useState(false);
  const [shieldTestResult, setShieldTestResult] = useState<{
    tested: boolean;
    active: boolean;
    message: string;
  } | null>(null);

  const topInset = Platform.OS === "web" ? 24 : insets.top;
  const bottomInset = Platform.OS === "web" ? 32 : insets.bottom;

  const handleMasterToggle = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    toggle();
  };

  const handleCategoryToggle = (id: string) => {
    Haptics.selectionAsync();
    toggleCategory(id);
  };

  const handleToggleRule = async (ruleText: string, isEnabled: boolean) => {
    Haptics.selectionAsync();
    await toggleRule(ruleText, isEnabled);
  };

  const handleReset = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    resetStats();
  };

  const handleAddRule = async () => {
    const trimmed = ruleInput.trim();
    if (!trimmed) return;
    setIsAdding(true);
    const ok = await addRule(trimmed);
    setIsAdding(false);
    if (ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setRuleInput("");
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert(
        "Invalid Rule",
        "Please enter a valid domain rule (e.g. ||ads.example.com^ or @@||whitelist.com^)."
      );
    }
  };

  const handleDeleteRule = async (rule: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await deleteRule(rule);
  };

  const handleRunShieldTest = async () => {
    setTestingShield(true);
    Haptics.selectionAsync();
    try {
      const blocked = await testProtection();
      setShieldTestResult({
        tested: true,
        active: blocked,
        message: blocked
          ? "Shield Active: Test tracking queries were successfully blocked by the filter engine."
          : "Shield Inactive: Test domain resolved. Ensure Content Filtering or Private DNS is turned on.",
      });
      Haptics.notificationAsync(
        blocked ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning
      );
    } catch {
      setShieldTestResult({
        tested: true,
        active: false,
        message: "Test completed with network error. Check connection.",
      });
    } finally {
      setTestingShield(false);
    }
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
      {/* Header */}
      <View style={styles.headerArea}>
        <View style={styles.headerRow}>
          <Text style={[styles.largeTitle, { color: colors.foreground }]}>Ad Blocker</Text>
          <View
            style={[
              styles.enginePill,
              { backgroundColor: enabled ? colors.primary + "18" : colors.secondary },
            ]}
          >
            <View
              style={[
                styles.engineDot,
                { backgroundColor: enabled ? colors.primary : colors.mutedForeground },
              ]}
            />
            <Text
              style={[
                styles.enginePillText,
                { color: enabled ? colors.primary : colors.mutedForeground },
              ]}
            >
              Zen Engine
            </Text>
          </View>
        </View>
        <Text style={[styles.subheadline, { color: colors.mutedForeground }]}>
          {activeRulesCount.toLocaleString()} filter rules active across local shields
        </Text>
      </View>

      {/* 1. MASTER CONTROL: Veilora Local VPN Content Filtering */}
      <View
        style={[
          styles.masterCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <Pressable
          onPress={handleMasterToggle}
          style={styles.masterTopRow}
          accessibilityRole="switch"
          accessibilityState={{ checked: enabled }}
          accessibilityLabel="Veilora Content Filtering"
          accessibilityHint="Toggles local on-device ad and tracker blocking"
        >
          <View style={styles.masterLeft}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: enabled ? colors.primary + "18" : colors.secondary },
              ]}
            >
              <Feather
                name={enabled ? "shield" : "shield-off"}
                size={20}
                color={enabled ? colors.primary : colors.mutedForeground}
              />
            </View>
            <View style={styles.masterTitles}>
              <Text style={[styles.rowTitle, { color: colors.foreground }]}>
                Veilora Content Filtering
              </Text>
              <Text style={[styles.rowSubtitle, { color: colors.mutedForeground }]}>
                {enabled ? "Active on local VPN tunnel" : "Local filtering disabled"}
              </Text>
            </View>
          </View>
          <Switch
            value={enabled}
            onValueChange={handleMasterToggle}
            trackColor={{ false: colors.secondary, true: colors.primary }}
            thumbColor="#ffffff"
          />
        </Pressable>

        <View style={[styles.cardDivider, { backgroundColor: colors.border }]} />

        {/* 3-Column Metrics Row */}
        <View style={styles.metricsRow}>
          <View style={styles.metricItem}>
            <Text style={[styles.metricLabel, { color: colors.mutedForeground }]}>
              Ads Blocked
            </Text>
            <Text
              style={[styles.metricValue, { color: colors.foreground }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {stats.adsBlocked.toLocaleString()}
            </Text>
          </View>
          <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />
          <View style={styles.metricItem}>
            <Text style={[styles.metricLabel, { color: colors.mutedForeground }]}>
              Trackers
            </Text>
            <Text
              style={[styles.metricValue, { color: colors.foreground }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {stats.trackersBlocked.toLocaleString()}
            </Text>
          </View>
          <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />
          <View style={styles.metricItem}>
            <Text style={[styles.metricLabel, { color: colors.mutedForeground }]}>
              Est. Data Saved
            </Text>
            <Text
              style={[styles.metricValue, { color: colors.foreground }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatBandwidth(stats.bandwidthSavedKb)}
            </Text>
          </View>
        </View>
      </View>

      {/* 2. ANDROID PRIVATE DNS CARD (Clearly distinguished from local tunnel) */}
      <View
        style={[
          styles.masterCard,
          { backgroundColor: colors.card, borderColor: colors.border, marginBottom: 20 },
        ]}
      >
        <View style={styles.dnsHeaderRow}>
          <View style={styles.dnsTitleLeft}>
            <Feather name="globe" size={18} color={colors.primary} />
            <Text style={[styles.rowTitle, { color: colors.foreground }]}>Android Private DNS</Text>
          </View>
          <Text
            style={[styles.dnsHostText, { color: colors.mutedForeground }]}
            numberOfLines={1}
            ellipsizeMode="middle"
          >
            {dnsHost}
          </Text>
        </View>
        <Text style={[styles.rowSubtitle, { color: colors.mutedForeground, marginBottom: 12 }]}>
          System-wide DNS-over-TLS (DoT) configured in Android settings. Works outside the VPN tunnel.
        </Text>

        <View style={styles.dnsActionsRow}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              void openDnsSettings();
            }}
            style={({ pressed }) => [
              styles.actionButton,
              { backgroundColor: colors.primary, opacity: pressed ? 0.8 : 1 },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Configure Private DNS in Android settings"
          >
            <Text style={styles.actionButtonText}>Configure DNS</Text>
            <Feather name="external-link" size={13} color="#ffffff" style={{ marginLeft: 4 }} />
          </Pressable>

          <Pressable
            onPress={handleRunShieldTest}
            disabled={testingShield}
            style={({ pressed }) => [
              styles.actionButton,
              { backgroundColor: colors.secondary, opacity: pressed ? 0.8 : 1 },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Test shield protection against ad tracking domain"
          >
            {testingShield ? (
              <ActivityIndicator size="small" color={colors.foreground} />
            ) : (
              <Text style={[styles.actionButtonTextSecondary, { color: colors.foreground }]}>
                Test Shield
              </Text>
            )}
          </Pressable>
        </View>

        {/* Test Shield Result Banner */}
        {shieldTestResult && (
          <View
            style={[
              styles.testResultBanner,
              {
                backgroundColor: shieldTestResult.active
                  ? colors.connected + "15"
                  : colors.connecting + "18",
                borderColor: shieldTestResult.active
                  ? colors.connected + "40"
                  : colors.connecting + "40",
              },
            ]}
          >
            <Feather
              name={shieldTestResult.active ? "check-circle" : "alert-triangle"}
              size={16}
              color={shieldTestResult.active ? colors.connected : colors.connecting}
            />
            <Text
              style={[
                styles.testResultText,
                { color: colors.foreground },
              ]}
            >
              {shieldTestResult.message}
            </Text>
          </View>
        )}
      </View>

      {/* 3. SECTION: FILTER CATEGORIES */}
      <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        FILTER CATEGORIES
      </Text>
      <View
        style={[
          styles.groupedCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        {categories.map((cat, index) => {
          const catColor = CATEGORY_COLORS[cat.id] || colors.primary;
          const isLast = index === categories.length - 1;

          return (
            <React.Fragment key={cat.id}>
              <View style={styles.categoryRow}>
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: cat.enabled ? catColor + "18" : colors.secondary },
                  ]}
                >
                  <Feather
                    name={cat.icon as any}
                    size={17}
                    color={cat.enabled ? catColor : colors.mutedForeground}
                  />
                </View>

                <View style={styles.categoryInfo}>
                  <Text style={[styles.rowTitle, { color: colors.foreground }]}>
                    {cat.label}
                  </Text>
                  <Text
                    style={[styles.rowSubtitle, { color: colors.mutedForeground }]}
                    numberOfLines={1}
                  >
                    {cat.description}
                  </Text>
                </View>

                <Switch
                  value={cat.enabled}
                  onValueChange={() => handleCategoryToggle(cat.id)}
                  trackColor={{ false: colors.secondary, true: colors.primary }}
                  thumbColor="#ffffff"
                  accessibilityLabel={`Toggle ${cat.label}`}
                />
              </View>
              {!isLast && (
                <View
                  style={[
                    styles.indentedDivider,
                    { backgroundColor: colors.border },
                  ]}
                />
              )}
            </React.Fragment>
          );
        })}
      </View>

      {/* 4. SECTION: FILTER SUBSCRIPTIONS */}
      <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        FILTER SUBSCRIPTIONS
      </Text>
      <View
        style={[
          styles.groupedCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        {[
          { name: "Veilora - Ads", source: "AdGuard Base & EasyList Mobile", type: "ads" },
          { name: "Veilora - Privacy", source: "EasyPrivacy & Mobile Spyware", type: "trackers" },
          { name: "Malware & Phishing", source: "URLhaus & Anti-Scam Shield", type: "malware" },
          { name: "Social Tracking Shield", source: "Fanboy's Social Widgets", type: "social" },
          { name: "Adult Content Shield", source: "NSFW & Explicit Network Filter", type: "adult" },
        ].map((sub, idx, arr) => {
          const isSubEnabled = categories.find((c) => c.id === sub.type)?.enabled ?? false;
          return (
            <React.Fragment key={sub.name}>
              <View style={styles.subscriptionRow}>
                <View style={styles.subscriptionInfo}>
                  <Text style={[styles.rowTitle, { color: colors.foreground }]}>{sub.name}</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.mutedForeground }]}>{sub.source}</Text>
                </View>
                <Switch
                  value={isSubEnabled}
                  onValueChange={() => handleCategoryToggle(sub.type)}
                  trackColor={{ false: colors.secondary, true: colors.primary }}
                  thumbColor="#ffffff"
                  accessibilityLabel={`Toggle subscription ${sub.name}`}
                />
              </View>
              {idx < arr.length - 1 && (
                <View style={[styles.plainDivider, { backgroundColor: colors.border }]} />
              )}
            </React.Fragment>
          );
        })}
      </View>

      {/* 5. SECTION: CUSTOM RULES (MY RULES) */}
      <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>
        CUSTOM RULES (MY RULES)
      </Text>
      <View
        style={[
          styles.groupedCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <View style={styles.addRuleRow}>
          <TextInput
            value={ruleInput}
            onChangeText={setRuleInput}
            placeholder="||ad.example.com^ or @@||allow.com^"
            placeholderTextColor={colors.mutedForeground}
            style={[styles.ruleInput, { color: colors.foreground, backgroundColor: colors.secondary }]}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="New custom rule input"
          />
          <Pressable
            onPress={handleAddRule}
            disabled={isAdding || !ruleInput.trim()}
            style={[
              styles.addButton,
              {
                backgroundColor: colors.primary,
                opacity: isAdding || !ruleInput.trim() ? 0.5 : 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Add custom rule"
          >
            <Text style={styles.addButtonText}>Add</Text>
          </Pressable>
        </View>

        <View style={[styles.plainDivider, { backgroundColor: colors.border }]} />

        {customRules.length === 0 ? (
          <View style={styles.emptyRules}>
            <Text style={[styles.emptyRulesText, { color: colors.mutedForeground }]}>
              No custom rules added yet.
            </Text>
          </View>
        ) : (
          customRules.map((rule) => (
            <React.Fragment key={rule.text}>
              <View style={styles.ruleRow}>
                <Text
                  style={[
                    styles.ruleText,
                    {
                      color: rule.enabled ? colors.foreground : colors.mutedForeground,
                      textDecorationLine: rule.enabled ? "none" : "line-through",
                    },
                  ]}
                  numberOfLines={1}
                >
                  {rule.text}
                </Text>
                <View style={styles.ruleActions}>
                  <Switch
                    value={rule.enabled}
                    onValueChange={(val) => handleToggleRule(rule.text, val)}
                    trackColor={{ false: colors.secondary, true: colors.primary }}
                    thumbColor="#ffffff"
                    accessibilityLabel={`Toggle rule ${rule.text}`}
                  />
                  <Pressable
                    onPress={() => handleDeleteRule(rule.text)}
                    hitSlop={8}
                    style={styles.deleteButton}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete rule ${rule.text}`}
                  >
                    <Feather name="trash-2" size={16} color={colors.destructive} />
                  </Pressable>
                </View>
              </View>
              <View style={[styles.plainDivider, { backgroundColor: colors.border }]} />
            </React.Fragment>
          ))
        )}
      </View>

      {/* Reset Stats */}
      <Pressable
        onPress={handleReset}
        style={styles.resetButton}
        accessibilityRole="button"
        accessibilityLabel="Reset blocking statistics"
      >
        <Text style={[styles.resetText, { color: colors.destructive }]}>
          Reset Statistics
        </Text>
      </Pressable>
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
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  largeTitle: {
    fontSize: 28,
    fontFamily: "Inter_700Bold",
    letterSpacing: -0.4,
    lineHeight: 34,
  },
  enginePill: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 14,
    gap: 6,
  },
  engineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  enginePillText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  subheadline: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    marginTop: 2,
  },
  masterCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    marginBottom: 16,
    gap: 12,
  },
  masterTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 48,
  },
  masterLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
    marginRight: 8,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  masterTitles: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  rowSubtitle: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    width: "100%",
  },
  metricsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingVertical: 2,
  },
  metricItem: {
    flex: 1,
    alignItems: "center",
  },
  metricLabel: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  metricValue: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    fontVariant: ["tabular-nums"],
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 22,
  },
  dnsHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  dnsTitleLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dnsHostText: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    flexShrink: 1,
  },
  dnsActionsRow: {
    flexDirection: "row",
    gap: 10,
  },
  actionButton: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  actionButtonText: {
    color: "#ffffff",
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  actionButtonTextSecondary: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  testResultBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
    marginTop: 4,
  },
  testResultText: {
    flex: 1,
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    lineHeight: 16,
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
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 52,
  },
  categoryInfo: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
    gap: 2,
  },
  indentedDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 62,
  },
  subscriptionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 52,
  },
  subscriptionInfo: {
    flex: 1,
    marginRight: 10,
    gap: 2,
  },
  plainDivider: {
    height: StyleSheet.hairlineWidth,
    width: "100%",
  },
  addRuleRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    gap: 8,
  },
  ruleInput: {
    flex: 1,
    height: 42,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  addButton: {
    height: 42,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  addButtonText: {
    color: "#ffffff",
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
  },
  emptyRules: {
    padding: 16,
    alignItems: "center",
  },
  emptyRulesText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  ruleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 50,
  },
  ruleText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    flex: 1,
    marginRight: 8,
  },
  ruleActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  deleteButton: {
    padding: 6,
    minHeight: 48,
    minWidth: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  resetButton: {
    alignSelf: "center",
    paddingVertical: 12,
    paddingHorizontal: 20,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  resetText: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
});
