import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  AppState,
  Keyboard,
  TextInput as RNTextInput,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { runOnJS } from "react-native-reanimated";
import {
  Button,
  Card,
  Chip,
  Divider,
  IconButton,
  List,
  Text,
} from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { hasFilteredYoutube, openFilteredYoutube } from "@/modules/veilora-vpn";
import { OneUISwitch } from "@/components/OneUISwitch";
import { useBlocker } from "@/context/BlockerContext";
import { useColors } from "@/hooks/useColors";

const CATEGORY_COLORS: Record<string, string> = {
  ads: "#E11D48",
  trackers: "#D97706",
  malware: "#DC2626",
  social: "#2563EB",
  adult: "#9333EA",
};

const CATEGORY_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  ads: "ban-outline",
  trackers: "eye-off-outline",
  malware: "bug-outline",
  social: "people-outline",
  adult: "shield-outline",
};

export default function BlockerScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const {
    enabled,
    toggle,
    categories,
    toggleCategory,
    stats,
    recentBlocked,
    customRules,
    addRule,
    toggleRule,
    deleteRule,
    activeRulesCount,
    resetStats,
    openDnsSettings,
  } = useBlocker();

  const [ruleInput, setRuleInput] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [externalDnsConflict, setExternalDnsConflict] = useState(false);
  const [blockedPage, setBlockedPage] = useState(0);

  const PAGE_SIZE = 10;
  const totalBlockedPages = Math.max(1, Math.ceil(recentBlocked.length / PAGE_SIZE));
  const safeBlockedPage = Math.min(blockedPage, totalBlockedPages - 1);
  const pagedBlocked = recentBlocked.slice(
    safeBlockedPage * PAGE_SIZE,
    (safeBlockedPage + 1) * PAGE_SIZE
  );

  const goBlockedPage = useCallback(
    (delta: number) => {
      setBlockedPage((p) => {
        const next = Math.min(Math.max(0, p + delta), totalBlockedPages - 1);
        if (next !== p) Haptics.selectionAsync();
        return next;
      });
    },
    [totalBlockedPages]
  );

  const blockedSwipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-24, 24])
        .failOffsetY([-12, 12])
        .onEnd((e) => {
          if (e.translationX < -40 || e.velocityX < -400) {
            runOnJS(goBlockedPage)(1);
          } else if (e.translationX > 40 || e.velocityX > 400) {
            runOnJS(goBlockedPage)(-1);
          }
        }),
    [goBlockedPage]
  );

  const checkPrivateDnsConflict = useCallback(async () => {
    // Only probe for external Private DNS conflict when Veilora's own blocker is off
    if (enabled) {
      setExternalDnsConflict(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const onlineRes = await fetch("https://www.google.com/generate_204", {
        signal: controller.signal,
      });
      if (!onlineRes.ok && onlineRes.status !== 204) {
        setExternalDnsConflict(false);
        return;
      }
      try {
        await fetch("https://pagead2.googlesyndication.com/favicon.ico", {
          signal: controller.signal,
          mode: "no-cors",
        });
        setExternalDnsConflict(false);
      } catch {
        setExternalDnsConflict(true);
      }
    } catch {
      setExternalDnsConflict(false);
    } finally {
      clearTimeout(timer);
    }
  }, [enabled]);

  useEffect(() => {
    void checkPrivateDnsConflict();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void checkPrivateDnsConflict();
    });
    return () => sub.remove();
  }, [checkPrivateDnsConflict]);

  const handleAddRule = async () => {
    const trimmed = ruleInput.trim();
    if (!trimmed) return;
    setIsAdding(true);
    try {
      await addRule(trimmed);
      setRuleInput("");
      Keyboard.dismiss();
    } catch (error) {
      Alert.alert("Invalid domain", error instanceof Error ? error.message : "Enter a valid domain.");
    } finally {
      setIsAdding(false);
    }
  };

  const handleResetStats = () => {
    Alert.alert("Reset Statistics", "Clear local blocked request counters?", [
      { text: "Cancel", style: "cancel" },
      { text: "Reset", style: "destructive", onPress: resetStats },
    ]);
  };

  return (
    <KeyboardAwareScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingTop: insets.top + 18,
          paddingBottom: insets.bottom + 96,
        },
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      bottomOffset={80}
    >
      <View style={styles.headerArea}>
        <View style={styles.headerRow}>
          <Text variant="headlineMedium" style={{ color: colors.foreground, fontWeight: "700" }}>
            Blocker
          </Text>
          <Chip
            compact
            style={{
              backgroundColor: enabled ? colors.connected + "1F" : colors.secondary,
            }}
            textStyle={{
              color: enabled ? colors.connected : colors.mutedForeground,
              fontSize: 12,
              fontWeight: "600",
            }}
            icon={() => (
              <View
                style={[
                  styles.engineDot,
                  { backgroundColor: enabled ? colors.connected : colors.mutedForeground },
                ]}
              />
            )}
          >
            {enabled ? "Active" : "Paused"}
          </Chip>
        </View>
      </View>

      {externalDnsConflict && (
        <Card
          mode="contained"
          style={[styles.card, { backgroundColor: colors.connecting + "1A" }]}
        >
          <View style={styles.conflictContent}>
            <View style={styles.conflictHeader}>
              <Ionicons name="warning-outline" size={20} color={colors.connecting} />
              <Text variant="titleSmall" style={{ flex: 1, color: colors.foreground, fontWeight: "700" }}>
                Private DNS Conflict Detected
              </Text>
            </View>
            <Text variant="bodySmall" style={{ color: colors.mutedForeground, lineHeight: 18 }}>
              Another Private DNS is active on this device and conflicts with Veilora Blocker. Set Private DNS to Off or Automatic.
            </Text>
            <Button
              mode="contained"
              compact
              buttonColor={colors.connecting}
              textColor={colors.dark ? "#16191C" : "#FFFFFF"}
              onPress={openDnsSettings}
              style={{ alignSelf: "flex-start", borderRadius: 12 }}
            >
              Open DNS Settings
            </Button>
          </View>
        </Card>
      )}

      <Card
        mode="contained"
        style={[styles.card, { backgroundColor: colors.card }]}
      >
        <List.Item
          title="Shield Protection"
          description={
            enabled
              ? `${activeRulesCount.toLocaleString()} filter rules active`
              : "Standalone DNS blocking is off"
          }
          titleStyle={{ color: colors.foreground, fontWeight: "600" }}
          descriptionStyle={{ color: colors.mutedForeground }}
          style={styles.catListItem}
          left={() => (
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: enabled ? colors.primary + "1F" : colors.secondary },
              ]}
            >
              <Ionicons
                name={enabled ? "shield-checkmark" : "shield-outline"}
                size={20}
                color={enabled ? colors.primary : colors.mutedForeground}
              />
            </View>
          )}
          right={() => (
            <OneUISwitch
              value={enabled}
              onValueChange={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                toggle();
              }}
              accessibilityLabel="Shield Protection"
            />
          )}
        />

        <Divider />

        <View style={styles.metricsRow}>
          <View style={styles.metricItem}>
            <Text variant="headlineSmall" style={{ color: colors.foreground, fontWeight: "700" }}>
              {stats.adsBlocked.toLocaleString()}
            </Text>
            <Text variant="labelSmall" style={{ color: colors.mutedForeground, marginTop: 2 }}>
              Ads Blocked
            </Text>
          </View>
          <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />
          <View style={styles.metricItem}>
            <Text variant="headlineSmall" style={{ color: colors.foreground, fontWeight: "700" }}>
              {stats.trackersBlocked.toLocaleString()}
            </Text>
            <Text variant="labelSmall" style={{ color: colors.mutedForeground, marginTop: 2 }}>
              Trackers
            </Text>
          </View>
          <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />
          <View style={styles.metricItem}>
            <Text variant="headlineSmall" style={{ color: colors.primary, fontWeight: "700" }}>
              {stats.totalRequests.toLocaleString()}
            </Text>
            <Text variant="labelSmall" style={{ color: colors.mutedForeground, marginTop: 2 }}>
              DNS queries
            </Text>
          </View>
        </View>
      </Card>

      {hasFilteredYoutube && (
        <Card mode="contained" style={[styles.card, { backgroundColor: colors.card }]}>
          <Card.Content style={{ gap: 8 }}>
            <Text variant="titleMedium">YouTube web</Text>
            <Text variant="bodyMedium" style={{ color: colors.mutedForeground }}>
              Filters ad requests and skips ads when Skip appears in this viewer.
              Some video ads may still play. This won't change the YouTube app.
            </Text>
            <Button
              icon="youtube"
              mode="outlined"
              onPress={() => void openFilteredYoutube().catch(() =>
                Alert.alert("Couldn't open YouTube", "Check that Android System WebView is installed and enabled.")
              )}
            >
              Open filtered viewer
            </Button>
          </Card.Content>
        </Card>
      )}

      <Text variant="labelLarge" style={[styles.sectionLabel, { color: colors.mutedForeground }]}>
        FILTER CATEGORIES
      </Text>

      <Card
        mode="contained"
        style={[styles.card, { backgroundColor: colors.card }]}
      >
        {categories.map((cat, idx) => {
          const accent = CATEGORY_COLORS[cat.id] || colors.primary;
          const iconName = CATEGORY_ICONS[cat.id] || "shield-outline";
          return (
            <React.Fragment key={cat.id}>
              <List.Item
                title={cat.label}
                description={`${cat.count.toLocaleString()} blocked · ${cat.description}`}
                titleStyle={{ color: colors.foreground, fontWeight: "600", fontSize: 15 }}
                descriptionStyle={{ color: colors.mutedForeground, fontSize: 12 }}
                descriptionNumberOfLines={2}
                style={styles.catListItem}
                left={() => (
                  <View style={[styles.catBadge, { backgroundColor: accent + "18" }]}>
                    <Ionicons name={iconName} size={18} color={accent} />
                  </View>
                )}
                right={() => (
                  <OneUISwitch
                    value={cat.enabled}
                    onValueChange={() => {
                      Haptics.selectionAsync();
                      toggleCategory(cat.id);
                    }}
                    disabled={!enabled}
                    accessibilityLabel={cat.label}
                  />
                )}
              />
              {idx < categories.length - 1 && <Divider />}
            </React.Fragment>
          );
        })}
      </Card>

      <Text variant="labelLarge" style={[styles.sectionLabel, { color: colors.mutedForeground }]}>
        CUSTOM BLOCKLIST
      </Text>

      <Card
        mode="contained"
        style={[styles.card, { backgroundColor: colors.card }]}
      >
        <View style={styles.addRuleRow}>
          <View style={[styles.ruleInputPill, { backgroundColor: colors.secondary }]}>
            <Ionicons name="globe-outline" size={18} color={colors.mutedForeground} />
            <RNTextInput
              value={ruleInput}
              onChangeText={setRuleInput}
              placeholder="ads.example.com"
              placeholderTextColor={colors.mutedForeground}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="done"
              onSubmitEditing={handleAddRule}
              style={[styles.ruleTextInput, { color: colors.foreground }]}
            />
          </View>
          <Button
            mode="contained"
            onPress={handleAddRule}
            disabled={isAdding || !ruleInput.trim()}
            loading={isAdding}
            style={styles.addRuleBtn}
          >
            Add
          </Button>
        </View>

        {customRules.length > 0 && (
          <>
            <Divider />
            {customRules.map((rule, idx) => (
              <React.Fragment key={rule.text}>
                <List.Item
                  title={rule.text}
                  titleStyle={{ color: colors.foreground, fontWeight: "500" }}
                  style={styles.catListItem}
                  right={() => (
                    <View style={styles.ruleActions}>
                      <OneUISwitch
                        value={rule.enabled}
                        onValueChange={() => {
                          Haptics.selectionAsync();
                          void toggleRule(rule.text, !rule.enabled);
                        }}
                      />
                      <IconButton style={{width:48,height:48,margin:0}}
                        icon="trash-can-outline"
                        size={18}
                        iconColor={colors.destructive}
                        onPress={() => void deleteRule(rule.text)}
                        accessibilityLabel={`Delete rule ${rule.text}`}
                      />
                    </View>
                  )}
                />
                {idx < customRules.length - 1 && <Divider />}
              </React.Fragment>
            ))}
          </>
        )}
      </Card>

      <Text variant="labelLarge" style={[styles.sectionLabel, { color: colors.mutedForeground }]}>
        BLOCKED DOMAINS
      </Text>

      <Card
        mode="contained"
        style={[styles.card, { backgroundColor: colors.card }]}
      >
        {pagedBlocked.length === 0 ? (
          <View style={styles.emptyBlockedBox}>
            <Ionicons name="shield-checkmark-outline" size={24} color={colors.mutedForeground} />
            <Text variant="bodyMedium" style={{ color: colors.foreground, fontWeight: "600", marginTop: 8 }}>
              No blocked domains yet
            </Text>
            <Text variant="bodySmall" style={{ color: colors.mutedForeground, textAlign: "center", marginTop: 2 }}>
              Enable Shield Protection to see blocked ad and tracker requests
            </Text>
          </View>
        ) : (
          <GestureDetector gesture={blockedSwipeGesture}>
            <View>
              <ScrollView
                style={styles.blockedScroll}
                nestedScrollEnabled
                showsVerticalScrollIndicator
              >
                {pagedBlocked.map((entry, idx) => {
                  const accent = CATEGORY_COLORS[entry.category] || colors.primary;
                  const timeStr = new Date(entry.timestamp).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  });
                  return (
                    <React.Fragment key={`${entry.id}-${idx}`}>
                      <View style={styles.blockedRow}>
                        <View style={[styles.blockedIconBadge, { backgroundColor: accent + "18" }]}>
                          <Ionicons
                            name={CATEGORY_ICONS[entry.category] || "ban-outline"}
                            size={16}
                            color={accent}
                          />
                        </View>
                        <View style={styles.blockedCenter}>
                          <Text
                            variant="bodyMedium"
                            style={{ color: colors.foreground, fontWeight: "600" }}
                            numberOfLines={1}
                          >
                            {entry.domain}
                          </Text>
                          <View style={[styles.categoryPill, { backgroundColor: accent + "1A" }]}>
                            <Text style={[styles.categoryPillText, { color: accent }]}>
                              {entry.category.toUpperCase()}
                            </Text>
                          </View>
                        </View>
                        <Text
                          variant="labelSmall"
                          style={{ color: colors.mutedForeground, fontVariant: ["tabular-nums"] }}
                        >
                          {timeStr}
                        </Text>
                      </View>
                      {idx < pagedBlocked.length - 1 && <Divider />}
                    </React.Fragment>
                  );
                })}
              </ScrollView>

              {totalBlockedPages > 1 && (
                <>
                  <Divider />
                  <View style={styles.paginationRow}>
                    <IconButton style={{width:48,height:48,margin:0}}
                      icon="chevron-left"
                      size={20}
                      disabled={safeBlockedPage === 0}
                      onPress={() => goBlockedPage(-1)}
                      accessibilityLabel="Previous blocked domains page"
                    />
                    <Text variant="labelMedium" style={{ color: colors.mutedForeground }}>
                      Page {safeBlockedPage + 1} of {totalBlockedPages} ({recentBlocked.length})
                    </Text>
                    <IconButton style={{width:48,height:48,margin:0}}
                      icon="chevron-right"
                      size={20}
                      disabled={safeBlockedPage >= totalBlockedPages - 1}
                      onPress={() => goBlockedPage(1)}
                      accessibilityLabel="Next blocked domains page"
                    />
                  </View>
                </>
              )}
            </View>
          </GestureDetector>
        )}
      </Card>

      <Button
        mode="contained-tonal"
        onPress={handleResetStats}
        buttonColor={colors.destructive + "1A"}
        textColor={colors.destructive}
        style={styles.resetButton}
      >
        Reset Statistics
      </Button>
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
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  engineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  card: {
    borderRadius: 24,
    marginBottom: 18,
    overflow: "hidden",
  },
  conflictContent: {
    padding: 18,
    gap: 10,
  },
  conflictHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  catListItem: {
    paddingRight: 14,
    paddingVertical: 4,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 14,
    alignSelf: "center",
  },
  catBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 14,
    alignSelf: "center",
  },
  metricsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingVertical: 16,
  },
  metricItem: {
    flex: 1,
    alignItems: "center",
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  sectionLabel: {
    marginBottom: 8,
    marginLeft: 8,
    letterSpacing: 0.6,
  },
  addRuleRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 10,
  },
  ruleInputPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    borderRadius: 16,
    paddingHorizontal: 14,
    gap: 10,
  },
  ruleTextInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
    textAlignVertical: "center",
  },
  addRuleBtn: {
    borderRadius: 16,
    height: 48,
    justifyContent: "center",
  },
  ruleActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  emptyBlockedBox: {
    alignItems: "center",
    paddingVertical: 24,
    paddingHorizontal: 20,
  },
  blockedScroll: {
    maxHeight: 330,
  },
  blockedRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  blockedIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  blockedCenter: {
    flex: 1,
    gap: 5,
    alignItems: "flex-start",
  },
  categoryPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  categoryPillText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  paginationRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  resetButton: {
    borderRadius: 16,
    marginTop: 4,
  },
});
