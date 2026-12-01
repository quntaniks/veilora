import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { PermissionsAndroid, Platform } from "react-native";

import { showUpdateNotification } from "@/modules/veilora-vpn";

const GITHUB_RELEASES_URL = "https://api.github.com/repos/quntaniks/veilora/releases/latest";
const LAST_CHECK_KEY = "@veilora/last_update_check";
const CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  downloadUrl: string;
  notes: string;
}

function normalizeVersion(raw: string): number[] {
  return raw
    .replace(/^v/i, "")
    .split("-")[0]
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
}

function isNewerVersion(latest: string, current: string): boolean {
  const a = normalizeVersion(latest);
  const b = normalizeVersion(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== "android" || Platform.Version < 33) return true;
  const granted = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
  );
  if (granted) return true;
  const res = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
  );
  return res === PermissionsAndroid.RESULTS.GRANTED;
}

export async function checkForAppUpdate(options?: {
  notify?: boolean;
  respectThrottle?: boolean;
}): Promise<UpdateCheckResult | null> {
  const currentVersion = Constants.expoConfig?.version ?? "1.0.0";
  if (options?.respectThrottle) {
    try {
      const last = await AsyncStorage.getItem(LAST_CHECK_KEY);
      if (last && Date.now() - Number(last) < CHECK_INTERVAL_MS) {
        return null;
      }
    } catch {}
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(GITHUB_RELEASES_URL, {
      signal: controller.signal,
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const tag = typeof data?.tag_name === "string" ? data.tag_name : "";
    if (!tag) return null;

    await AsyncStorage.setItem(LAST_CHECK_KEY, String(Date.now())).catch(() => {});

    const latestVersion = tag.replace(/^v/i, "");
    const apkAsset = Array.isArray(data?.assets)
      ? data.assets.find((a: any) => typeof a?.name === "string" && a.name.endsWith(".apk"))
      : null;
    const downloadUrl =
      apkAsset?.browser_download_url ||
      data?.html_url ||
      "https://github.com/quntaniks/veilora/releases";
    const notes =
      typeof data?.body === "string"
        ? data.body.trim().split("\n")[0].slice(0, 140)
        : "";
    const updateAvailable = isNewerVersion(latestVersion, currentVersion);

    if (updateAvailable && options?.notify) {
      const allowed = await ensureNotificationPermission();
      if (allowed) {
        await showUpdateNotification(latestVersion, downloadUrl, notes || undefined);
      }
    }

    return {
      currentVersion,
      latestVersion,
      updateAvailable,
      downloadUrl,
      notes,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
