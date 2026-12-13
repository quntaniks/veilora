import assert from "node:assert/strict";
import test from "node:test";
import { selectAndroidRelease } from "../services/androidRelease.ts";

function apk(code) {
  const tag_name = "android-v1.0.0-" + code;
  return {
    tag_name,
    assets: [{
      name: "app.apk",
      browser_download_url: "https://github.com/quntaniks/veilora/releases/download/" + tag_name + "/app.apk",
    }],
  };
}

test("uses highest published Android versionCode regardless of desktop release order", () => {
  const best = selectAndroidRelease([
    { tag_name: "latest" }, { tag_name: "v9.0.0" }, apk(9), apk(100), apk(11),
    { ...apk(110), draft: true }, { ...apk(120), prerelease: true },
    { ...apk(130), assets: [] }, { ...apk(140), assets: apk(50).assets },
  ]);
  assert.equal(best.code, 100);
  assert.equal(best.url, apk(100).assets[0].browser_download_url);
});

test("never offers unrelated, legacy, or substituted packages", () => {
  const bad = apk(200);
  bad.assets[0].browser_download_url = "https://example.org/app.apk";
  assert.equal(selectAndroidRelease([bad, { ...apk(300), tag_name: "android-300" }, apk(0)]), undefined);
});
