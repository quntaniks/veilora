const releases = "https://github.com/quntaniks/veilora/releases/download/";

interface Release {
  draft?: boolean;
  prerelease?: boolean;
  tag_name?: string;
  body?: string;
  assets?: { name?: string; browser_download_url?: string; state?: string }[];
}

// Production tags encode the same versionCode written before Expo prebuild.
// Old android-N tags used workflow counters unrelated to the installed APK.
export function selectAndroidRelease(rows: Release[]) {
  let best: { code: number; version: string; url: string; notes: string } | undefined;
  for (const row of rows) {
    if (!row || row.draft || row.prerelease || !Array.isArray(row.assets)) continue;
    const match = /^android-v(\d+\.\d+\.\d+)-([1-9]\d*)$/.exec(row.tag_name ?? "");
    if (!match) continue;
    const code = Number(match[2]);
    if (code > 2100000000 || code <= (best?.code ?? 0)) continue;
    const url = releases + row.tag_name + "/app.apk";
    if (!row.assets.some(a => a?.name === "app.apk" && a.browser_download_url === url &&
      (!a.state || a.state === "uploaded"))) continue;
    best = {
      code, version: match[1] + " (build " + code + ")", url,
      notes: typeof row.body === "string" ? row.body.trim().split("\n")[0].slice(0, 140) : "",
    };
  }
  return best;
}
