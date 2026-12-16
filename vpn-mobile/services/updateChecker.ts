import { selectAndroidRelease } from "./androidRelease";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { PermissionsAndroid, Platform } from "react-native";

import { showUpdateNotification } from "@/modules/veilora-vpn";

const GITHUB_RELEASES_URL = "https://api.github.com/repos/quntaniks/veilora/releases?per_page=100";
const CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  noRelease?: boolean;
  downloadUrl: string;
  notes: string;
}

const buildCode = Constants.platform?.android?.versionCode ?? Constants.expoConfig?.android?.versionCode ?? 1;
export const currentVersion = (Constants.expoConfig?.version ?? "Unknown") + " (build " + buildCode + ")";
const LAST_CHECK_KEY = "@veilora/android_check_" + buildCode;
const LAST_NOTICE = "@veilora/android_last_notice";
let pending: Promise<UpdateCheckResult | null> | undefined;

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
  if (Platform.OS !== "android") return null;
  if (options?.respectThrottle) {
    try {
      const last = await AsyncStorage.getItem(LAST_CHECK_KEY);
      if (last && Date.now() - Number(last) < CHECK_INTERVAL_MS) {
        return null;
      }
    } catch {}
  }

  if (!pending) {
    pending = fetchUpdate(options?.notify ?? false).finally(() => { pending = undefined; });
  }
  return pending;
}

async function fetchUpdate(notify: boolean): Promise<UpdateCheckResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(GITHUB_RELEASES_URL, {
      signal: controller.signal,
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data)) return null;
    const release = selectAndroidRelease(data);
    if (!release) {
      await AsyncStorage.setItem(LAST_CHECK_KEY, String(Date.now())).catch(() => {});
      return { currentVersion, latestVersion: "", downloadUrl: "", notes: "", updateAvailable: false, noRelease: true };
    }
    const updateAvailable = release.code > buildCode;
    if (updateAvailable && notify) {
      const previous = await AsyncStorage.getItem(LAST_NOTICE).catch(() => null);
      if (previous !== String(release.code)) {
        try {
          if (await ensureNotificationPermission() &&
              await showUpdateNotification(release.version, release.url, release.notes || undefined)) {
            await AsyncStorage.setItem(LAST_NOTICE, String(release.code));
          }
        } catch {
          // Notification failures must not hide a valid update in Settings.
        }
      }
    }
    await AsyncStorage.setItem(LAST_CHECK_KEY, String(Date.now())).catch(() => {});
    return {
      currentVersion,
      latestVersion: release.version,
      updateAvailable,
      downloadUrl: release.url,
      notes: release.notes,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
