#!/usr/bin/env python3
"""Fetch, verify, and stage the pinned OpenVPN Android native runtime and notices.

Reads scripts/android-vpn-runtime.lock.json, verifies the upstream APK SHA-256,
extracts libovpnexec.so and libopenvpn.so for every pinned ABI into
vpn-mobile/modules/veilora-vpn/android/src/main/jniLibs/<abi>/,
and stages required third-party notices into assets/notices/.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent.parent
LOCK_PATH = ROOT / "scripts" / "android-vpn-runtime.lock.json"
MODULE_ANDROID = ROOT / "vpn-mobile" / "modules" / "veilora-vpn" / "android"
JNI_LIBS_DIR = MODULE_ANDROID / "src" / "main" / "jniLibs"
NOTICES_DIR = MODULE_ANDROID / "src" / "main" / "assets" / "notices"


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def already_staged(lock: dict) -> bool:
    for abi, libs in lock["abis"].items():
        for lib_name, meta in libs.items():
            target = JNI_LIBS_DIR / abi / lib_name
            if not target.is_file() or sha256_file(target) != meta["sha256"]:
                return False
    for notice in ("COPYING.md", "LICENSE", "OPENVPN-ANDROID-NOTICE.txt"):
        if not (NOTICES_DIR / notice).is_file():
            return False
    return True


def obtain_apk(lock: dict, cache_dir: Path) -> Path:
    apk_name = f"ics-openvpn-{lock['version'].lstrip('v')}.apk"
    candidates = [
        cache_dir / apk_name,
        Path(tempfile.gettempdir()) / "ics_inspect" / apk_name,
    ]
    for candidate in candidates:
        if candidate.is_file() and sha256_file(candidate) == lock["apkSha256"]:
            print(f"Using verified cached APK: {candidate}")
            return candidate

    cache_dir.mkdir(parents=True, exist_ok=True)
    dest = cache_dir / apk_name
    print(f"Downloading {lock['apkUrl']}...")
    req = urllib.request.Request(lock["apkUrl"], headers={"User-Agent": "Veilora-Build/1.0"})
    with urllib.request.urlopen(req, timeout=120) as resp, open(dest, "wb") as out:
        shutil.copyfileobj(resp, out)

    actual = sha256_file(dest)
    if actual != lock["apkSha256"]:
        dest.unlink(missing_ok=True)
        raise RuntimeError(
            f"Upstream APK SHA-256 mismatch: expected {lock['apkSha256']}, got {actual}"
        )
    return dest


def stage_notices(lock: dict) -> None:
    NOTICES_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ROOT / "COPYING.md", NOTICES_DIR / "COPYING.md")
    shutil.copy2(ROOT / "LICENSE", NOTICES_DIR / "LICENSE")
    notice_text = (
        f"Veilora Android OpenVPN Runtime Notice\n"
        f"======================================\n\n"
        f"Engine: {lock['engine']} ({lock['version']}, OpenVPN {lock['openvpnCore']})\n"
        f"License: {lock['license']}\n"
        f"Upstream Repository: {lock['upstreamRepo']}\n"
        f"Corresponding Source: {lock['sourceArchiveUrl']}\n"
        f"Veilora Repository: https://github.com/quntaniks/veilora\n\n"
        f"The bundled native binaries (libovpnexec.so, libopenvpn.so) are executed as\n"
        f"an independent child process under GPLv2 with the OpenSSL Special Exception.\n"
        f"See COPYING.md for full license text and third-party notices.\n"
    )
    (NOTICES_DIR / "OPENVPN-ANDROID-NOTICE.txt").write_text(notice_text, encoding="utf-8")


def main() -> None:
    lock = json.loads(LOCK_PATH.read_text(encoding="utf-8"))
    if already_staged(lock):
        print(f"Android VPN runtime {lock['version']} already staged and verified.")
        return

    cache_dir = ROOT / "vpn-mobile" / ".cache" / "android-vpn"
    apk_path = obtain_apk(lock, cache_dir)

    with zipfile.ZipFile(apk_path, "r") as z:
        for abi, libs in lock["abis"].items():
            abi_dir = JNI_LIBS_DIR / abi
            abi_dir.mkdir(parents=True, exist_ok=True)
            for lib_name, meta in libs.items():
                zip_entry = f"lib/{abi}/{lib_name}"
                data = z.read(zip_entry)
                actual_sha = sha256_bytes(data)
                if actual_sha != meta["sha256"]:
                    raise RuntimeError(
                        f"SHA-256 mismatch for {zip_entry}: expected {meta['sha256']}, got {actual_sha}"
                    )
                (abi_dir / lib_name).write_bytes(data)
                print(f"  Staged {zip_entry} ({len(data)} bytes, SHA256 {actual_sha[:12]}...)")

    stage_notices(lock)
    print(f"Android VPN runtime {lock['version']} staged successfully for ABIs: {', '.join(lock['abis'].keys())}")


if __name__ == "__main__":
    main()
