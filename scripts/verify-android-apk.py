#!/usr/bin/env python3
"""Verify a built Veilora Android APK for OpenVPN runtime, VpnService, and notices."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parent.parent
LOCK_PATH = ROOT / "scripts" / "android-vpn-runtime.lock.json"


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def find_aapt2() -> str | None:
    sdk_candidates = [
        os.environ.get("ANDROID_HOME"),
        os.environ.get("ANDROID_SDK_ROOT"),
        str(Path.home() / "AppData" / "Local" / "Android" / "Sdk"),
        str(Path.home() / "Android" / "Sdk"),
    ]
    for sdk in sdk_candidates:
        if not sdk:
            continue
        bt = Path(sdk) / "build-tools"
        if not bt.is_dir():
            continue
        versions = sorted(bt.iterdir(), reverse=True)
        for v in versions:
            exe = v / ("aapt2.exe" if sys.platform == "win32" else "aapt2")
            if exe.is_file():
                return str(exe)
    return None


def verify_apk(apk_path: Path) -> None:
    if not apk_path.is_file():
        raise FileNotFoundError(f"APK not found: {apk_path}")

    lock = json.loads(LOCK_PATH.read_text(encoding="utf-8"))
    apk_sha = sha256_file(apk_path)
    print(f"Inspecting APK: {apk_path}")
    print(f"APK SHA-256:    {apk_sha}")
    print(f"APK Size:       {apk_path.stat().st_size} bytes")

    with zipfile.ZipFile(apk_path, "r") as z:
        names = set(z.namelist())

        # 1. Verify native OpenVPN binaries for every pinned ABI
        for abi, libs in lock["abis"].items():
            for lib_name, meta in libs.items():
                entry = f"lib/{abi}/{lib_name}"
                if entry not in names:
                    raise AssertionError(f"APK missing native library: {entry}")
                actual_sha = sha256_bytes(z.read(entry))
                if actual_sha != meta["sha256"]:
                    raise AssertionError(
                        f"Native library SHA-256 mismatch for {entry}: expected {meta['sha256']}, got {actual_sha}"
                    )
        print(f"  [PASS] Native OpenVPN {lock['version']} binaries verified for ABIs: {', '.join(lock['abis'].keys())}")

        # 2. Verify bundled third-party notices
        required_notices = (
            "assets/notices/COPYING.md",
            "assets/notices/LICENSE",
            "assets/notices/OPENVPN-ANDROID-NOTICE.txt",
        )
        for notice in required_notices:
            if notice not in names:
                raise AssertionError(f"APK missing notice file: {notice}")
            text = z.read(notice).decode("utf-8", errors="ignore")
            if len(text.strip()) < 100:
                raise AssertionError(f"APK notice file appears empty or truncated: {notice}")
        copying = z.read("assets/notices/COPYING.md").decode("utf-8", errors="ignore")
        if "ics-openvpn" not in copying or lock["version"] not in copying:
            raise AssertionError(f"APK COPYING.md missing ics-openvpn {lock['version']} notice")
        print("  [PASS] Third-party notices verified in assets/notices/")

        if "AndroidManifest.xml" not in names:
            raise AssertionError("APK missing AndroidManifest.xml")

    # 3. Verify AndroidManifest.xml declarations using aapt2
    aapt2 = find_aapt2()
    if not aapt2:
        raise RuntimeError("aapt2 not found in Android SDK build-tools; cannot inspect binary AndroidManifest.xml")

    proc = subprocess.run(
        [aapt2, "dump", "xmltree", "--file", "AndroidManifest.xml", str(apk_path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise AssertionError(f"aapt2 failed on AndroidManifest.xml: {proc.stderr or proc.stdout}")

    manifest_tree = proc.stdout
    required_manifest_tokens = (
        "android.permission.INTERNET",
        "android.permission.FOREGROUND_SERVICE",
        "android.permission.FOREGROUND_SERVICE_SPECIAL_USE",
        "android.permission.POST_NOTIFICATIONS",
        "com.veilora.vpn.VeiloraVpnService",
        "android.permission.BIND_VPN_SERVICE",
        "android.net.VpnService",
        "extractNativeLibs",
    )
    for token in required_manifest_tokens:
        if token not in manifest_tree:
            raise AssertionError(f"APK AndroidManifest.xml missing required declaration: {token}")
    print("  [PASS] AndroidManifest.xml VpnService, permissions, and extractNativeLibs verified")
    print("ALL ANDROID APK CHECKS PASSED.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify Veilora Android APK compliance")
    parser.add_argument("apk", type=Path, help="Path to the built APK")
    args = parser.parse_args()
    verify_apk(args.apk)
    return 0


if __name__ == "__main__":
    sys.exit(main())
