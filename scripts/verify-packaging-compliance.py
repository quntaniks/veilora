#!/usr/bin/env python3
"""Comprehensive Release Packaging & Source Disclosure Compliance Verification Suite.

Validates that:
1. Notice documents (COPYING.md, eula.txt) align exactly with scripts/vpn-runtime.lock.json.
2. Mobile map (vpn-mobile/constants/worldSvg.ts) is clean public-domain cartography with no proprietary assets.
3. Actual distribution packages (Windows ZIPs, Linux tarballs, NSIS installer) exist,
   contain the expected binaries, and bundle readable, applicable COPYING.md & LICENSE notices.
4. Finished source bundles (Veilora-vpn-sources.zip, SoftEther sources) match the exact build inputs,
   lockfile hashes, and build scripts.
5. Fails immediately if expected artifacts are missing, if an artifact directory is empty,
   or if a source bundle from another build is substituted.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tarfile
import tempfile
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parent.parent


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def compute_file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


# ==============================================================================
# 1. Notice Documents & Lockfile Alignment
# ==============================================================================

def verify_notices_and_lockfile(root: Path = ROOT) -> dict[str, str]:
    print("[1/5] Verifying lockfile vs notice documents...")
    lock_path = root / "scripts/vpn-runtime.lock.json"
    copying_path = root / "COPYING.md"
    eula_path = root / "build/windows/installer/resources/eula.txt"

    if not lock_path.exists():
        raise FileNotFoundError(f"Missing lockfile: {lock_path}")
    if not copying_path.exists():
        raise FileNotFoundError(f"Missing COPYING.md: {copying_path}")
    if not eula_path.exists():
        raise FileNotFoundError(f"Missing eula.txt: {eula_path}")

    lock_data = json.loads(lock_path.read_text(encoding="utf-8"))
    tap_source = next(
        (s for s in lock_data.get("sources", []) if "tap-windows6" in s.get("name", "")),
        None,
    )
    if not tap_source:
        raise ValueError("tap-windows6 entry not found in lockfile sources")

    tap_version = tap_source["name"].replace("tap-windows6-", "").replace(".tar.gz", "")
    ovpn_source = next(
        (s for s in lock_data.get("sources", []) if s.get("name", "").startswith("openvpn-")),
        None,
    )
    ovpn_version = ovpn_source["name"].replace("openvpn-", "").replace(".tar.gz", "") if ovpn_source else "2.7.9"

    copying_text = copying_path.read_text(encoding="utf-8")
    eula_text = eula_path.read_text(encoding="utf-8")

    expected_tap = f"### TAP-Windows6 Driver\n- **Version**: {tap_version}"
    if expected_tap not in copying_text:
        raise AssertionError(
            f"COPYING.md does not match lockfile TAP version {tap_version}!"
        )
    if "Version: 9.24.7" in copying_text:
        raise AssertionError("Stale TAP version 9.24.7 found in COPYING.md")

    if "Apache License 2.0 (Apache-2.0)" not in copying_text:
        raise AssertionError("COPYING.md must describe SoftEther as Apache License 2.0")

    if "Apache License, Version 2.0 (Apache-2.0)" not in eula_text:
        raise AssertionError("eula.txt must describe SoftEther as Apache License 2.0")

    if f"TAP-Windows6 Driver (v{tap_version})" not in eula_text:
        raise AssertionError(f"eula.txt must cite TAP-Windows6 Driver v{tap_version}")

    print(f"       TAP version: {tap_version}, OpenVPN: {ovpn_version}")
    print("       Notice documents and lockfile alignment: PASS")
    return {"tap_version": tap_version, "openvpn_version": ovpn_version}


# ==============================================================================
# 2. Mobile World Map Provenance
# ==============================================================================

def verify_mobile_map_provenance(root: Path = ROOT) -> None:
    print("[2/5] Verifying mobile map asset provenance...")
    world_svg_path = root / "vpn-mobile/constants/worldSvg.ts"
    if not world_svg_path.exists():
        raise FileNotFoundError(f"Missing mobile map file: {world_svg_path}")

    content = world_svg_path.read_text(encoding="utf-8")
    if "VEILORA_WORLD_SVG_RAW" not in content or "PROTON_WORLD_SVG_RAW" not in content:
        raise AssertionError("worldSvg.ts missing expected SVG exports")

    if "Natural Earth Cultural Vectors" not in content:
        raise AssertionError("worldSvg.ts missing documented Natural Earth dataset reference")

    idx = content.find("export const VEILORA_WORLD_SVG_RAW")
    raw_svg_block = content[idx:]
    if "Gruppe6078" in raw_svg_block or "Gruppe6077" in raw_svg_block:
        raise AssertionError("worldSvg.ts still contains unverified proprietary Proton Adobe Illustrator layers (Gruppe6078)")

    # Validate that the SVG literal parses as valid XML
    import re
    m = re.search(r'"(<svg[\s\S]+</svg>)"', raw_svg_block)
    if not m:
        raise AssertionError("Could not extract SVG literal from worldSvg.ts")
    svg_str = m.group(1).replace('\\"', '"')
    try:
        tree = ET.fromstring(svg_str)
    except ET.ParseError as e:
        raise AssertionError(f"worldSvg.ts contains malformed SVG XML: {e}")

    # Check that country groups exist
    groups = [el.attrib.get("id") for el in tree.findall(".//{http://www.w3.org/2000/svg}g") if "id" in el.attrib]
    required_countries = ["UnitedStatesofAmerica", "Germany", "Japan", "Australia", "UnitedKingdom"]
    for c in required_countries:
        if c not in groups:
            raise AssertionError(f"worldSvg.ts missing required country group: {c}")

    print(f"       Clean public-domain SVG verified ({len(groups)} country groups): PASS")


# ==============================================================================
# 3. Distribution Package Inspection
# ==============================================================================

def find_7z_binary() -> str | None:
    """Locate 7-Zip executable if available for inspecting NSIS installers."""
    candidates = [
        shutil.which("7z"),
        shutil.which("7za"),
        os.environ.get("ProgramFiles", "C:\\Program Files") + "\\7-Zip\\7z.exe",
        os.environ.get("ProgramFiles(x86)", "C:\\Program Files (x86)") + "\\7-Zip\\7z.exe",
    ]
    for c in candidates:
        if c and Path(c).is_file():
            return str(c)
    return None


def verify_embedded_payloads(executable: bytes, payloads: tuple[Path, ...], package: Path) -> None:
    for payload in payloads:
        data = payload.read_bytes()
        if not data or data not in executable:
            raise AssertionError(f"{package.name}: Veilora.exe is missing the exact runtime {payload.name}")


def verify_windows_executable_resources(data: bytes, source_name: str, require_as_invoker: bool = True) -> dict[str, str]:
    """Verifies that a Windows Veilora.exe PE binary embeds:
    1. RT_GROUP_ICON (14) at resource ID 3 (the icon ID loaded by Wails runtime winc.AppIconID = 3)
    2. RT_ICON (3) image entries
    3. RT_MANIFEST (24) at resource ID 1 containing requestedExecutionLevel level="asInvoker"
    """
    if len(data) < 0x40 or data[:2] != b"MZ":
        raise AssertionError(f"{source_name} is not a valid Windows PE binary (missing MZ header)")

    e_lfanew = struct.unpack_from("<I", data, 0x3C)[0]
    if len(data) < e_lfanew + 4 or data[e_lfanew : e_lfanew + 4] != b"PE\x00\x00":
        raise AssertionError(f"{source_name} is not a valid Windows PE binary (missing PE signature)")

    opt_header_offset = e_lfanew + 24
    if len(data) < opt_header_offset + 2:
        raise AssertionError(f"{source_name} truncated PE optional header")
    magic = struct.unpack_from("<H", data, opt_header_offset)[0]
    num_sections = struct.unpack_from("<H", data, e_lfanew + 6)[0]

    # DataDirectory[2] is the Resource Directory table
    rsrc_entry_offset = opt_header_offset + (112 if magic == 0x20B else 96) + 16
    if len(data) < rsrc_entry_offset + 8:
        raise AssertionError(f"{source_name} truncated PE DataDirectory")
    rsrc_rva, rsrc_sz = struct.unpack_from("<II", data, rsrc_entry_offset)
    if rsrc_rva == 0 or rsrc_sz == 0:
        raise AssertionError(f"{source_name} has no resource section (RVA={rsrc_rva}, Size={rsrc_sz})")

    sections_offset = opt_header_offset + (240 if magic == 0x20B else 224)

    def rva_to_raw(rva: int) -> int | None:
        for i in range(num_sections):
            sec = data[sections_offset + i * 40 : sections_offset + (i + 1) * 40]
            if len(sec) < 40:
                break
            vsize, vrva, raw_size, raw_ptr = struct.unpack_from("<IIII", sec, 8)
            if vrva <= rva < vrva + max(vsize, raw_size):
                return raw_ptr + (rva - vrva)
        return None

    rsrc_raw_offset = rva_to_raw(rsrc_rva)
    if rsrc_raw_offset is None or rsrc_raw_offset + 16 > len(data):
        raise AssertionError(f"{source_name} resource directory offset could not be mapped from RVA 0x{rsrc_rva:X}")

    named_entries, id_entries = struct.unpack_from("<HH", data, rsrc_raw_offset + 12)
    types: dict[int, dict[int, tuple[int, bytes]]] = {}
    for i in range(named_entries + id_entries):
        entry_offset = rsrc_raw_offset + 16 + i * 8
        if entry_offset + 8 > len(data):
            break
        type_id, offset_to_data = struct.unpack_from("<II", data, entry_offset)
        dir_offset = rsrc_raw_offset + (offset_to_data & 0x7FFFFFFF)
        if dir_offset + 16 > len(data):
            continue
        n_named, n_id = struct.unpack_from("<HH", data, dir_offset + 12)
        names: dict[int, tuple[int, bytes]] = {}
        for j in range(n_named + n_id):
            e_off = dir_offset + 16 + j * 8
            if e_off + 8 > len(data):
                break
            res_id, sub_off = struct.unpack_from("<II", data, e_off)
            sub_dir_off = rsrc_raw_offset + (sub_off & 0x7FFFFFFF)
            if sub_dir_off + 16 > len(data):
                continue
            l_named, l_id = struct.unpack_from("<HH", data, sub_dir_off + 12)
            for k in range(l_named + l_id):
                leaf_entry = sub_dir_off + 16 + k * 8
                if leaf_entry + 8 > len(data):
                    break
                lang_id, leaf_off = struct.unpack_from("<II", data, leaf_entry)
                leaf_data_off = rsrc_raw_offset + (leaf_off & 0x7FFFFFFF)
                if leaf_data_off + 8 > len(data):
                    continue
                data_rva, data_size = struct.unpack_from("<II", data, leaf_data_off)
                raw_data_offset = rva_to_raw(data_rva)
                res_content = data[raw_data_offset : raw_data_offset + data_size] if raw_data_offset else b""
                names[res_id] = (data_size, res_content)
        types[type_id] = names

    # 1. RT_GROUP_ICON (14) must have resource ID 3 (Wails window icon requirement)
    if 14 not in types or 3 not in types[14]:
        found_group_ids = list(types.get(14, {}).keys())
        raise AssertionError(
            f"{source_name} missing RT_GROUP_ICON resource ID 3 (Wails window icon requirement). Found group icon IDs: {found_group_ids}"
        )

    # 2. RT_ICON (3) must have at least one icon entry
    if 3 not in types or not types[3]:
        raise AssertionError(f"{source_name} missing RT_ICON resource entries")

    # 3. RT_MANIFEST (24) must have resource ID 1 and requestedExecutionLevel asInvoker
    if 24 not in types or 1 not in types[24]:
        found_manifest_ids = list(types.get(24, {}).keys())
        raise AssertionError(
            f"{source_name} missing RT_MANIFEST resource ID 1. Found manifest IDs: {found_manifest_ids}"
        )
    manifest_bytes = types[24][1][1]
    manifest_str = manifest_bytes.decode("utf-8", errors="ignore")
    if require_as_invoker:
        if 'level="asInvoker"' not in manifest_str and "level='asInvoker'" not in manifest_str:
            raise AssertionError(
                f"{source_name} RT_MANIFEST does not specify requestedExecutionLevel level=\"asInvoker\" (preserves normal sign-in behavior). Manifest: {manifest_str[:250]}..."
            )

    print(f"       Verified PE resources in {source_name}: RT_GROUP_ICON ID 3, RT_ICON entries, RT_MANIFEST ID 1 asInvoker")
    return {"manifest": manifest_str, "group_icon_id": "3"}


def inspect_single_package(path: Path, payloads: tuple[Path, ...] = ()) -> dict[str, str]:
    """Inspects a single package (ZIP, tarball, or NSIS installer), verifying required files and notices."""
    if not path.is_file():
        raise FileNotFoundError(f"Package file not found: {path}")

    filename = path.name.lower()
    res = {"path": str(path), "sha256": compute_file_sha256(path)}

    if filename.endswith(".zip"):
        try:
            with zipfile.ZipFile(path, "r") as z:
                names = z.namelist()
                base_names = [Path(n).name for n in names]

                if "COPYING.md" not in base_names:
                    raise AssertionError(f"ZIP package {path.name} missing COPYING.md (entries: {names})")
                if "LICENSE" not in base_names:
                    raise AssertionError(f"ZIP package {path.name} missing LICENSE (entries: {names})")

                # Check that executable is present
                if not any(n.endswith(".exe") or n == "Veilora" for n in base_names):
                    raise AssertionError(f"ZIP package {path.name} missing main executable (entries: {names})")

                exe_entry = next((n for n in names if Path(n).name.lower() in ("veilora.exe", "veilora")), None)
                if exe_entry and exe_entry.lower().endswith(".exe"):
                    exe_bytes = z.read(exe_entry)
                    if payloads:
                        verify_embedded_payloads(exe_bytes, payloads, path)
                    if len(exe_bytes) > 4096:
                        verify_windows_executable_resources(exe_bytes, f"{path.name}!{exe_entry}")

                # Validate readable, non-trivial content
                copying_data = z.read(next(n for n in names if Path(n).name == "COPYING.md")).decode("utf-8", errors="ignore")
                license_data = z.read(next(n for n in names if Path(n).name == "LICENSE")).decode("utf-8", errors="ignore")

                if len(copying_data.strip()) < 200 or "Veilora" not in copying_data:
                    raise AssertionError(f"ZIP package {path.name} has invalid or empty COPYING.md")
                if len(license_data.strip()) < 200 or "Permission is hereby granted" not in license_data:
                    raise AssertionError(f"ZIP package {path.name} has invalid or empty LICENSE")
        except (zipfile.BadZipFile, zipfile.LargeZipFile) as e:
            raise AssertionError(f"Corrupted or invalid ZIP package {path.name}: {e}") from e

    elif filename.endswith(".tar.gz") or filename.endswith(".tgz"):
        try:
            with tarfile.open(path, "r:gz") as t:
                names = t.getnames()
                base_names = [Path(n).name for n in names]

                if "COPYING.md" not in base_names:
                    raise AssertionError(f"Tarball {path.name} missing COPYING.md (entries: {names})")
                if "LICENSE" not in base_names:
                    raise AssertionError(f"Tarball {path.name} missing LICENSE (entries: {names})")

                if not any(n == "Veilora" or n.endswith(".exe") for n in base_names):
                    raise AssertionError(f"Tarball {path.name} missing main executable (entries: {names})")

                c_f = t.extractfile(next(n for n in names if Path(n).name == "COPYING.md"))
                l_f = t.extractfile(next(n for n in names if Path(n).name == "LICENSE"))
                if not c_f or not l_f:
                    raise AssertionError(f"Failed to read notice files from {path.name}")
                c_text = c_f.read().decode("utf-8", errors="ignore")
                l_text = l_f.read().decode("utf-8", errors="ignore")
                if len(c_text.strip()) < 200 or "Veilora" not in c_text:
                    raise AssertionError(f"Tarball {path.name} has invalid or empty COPYING.md")
                if len(l_text.strip()) < 200 or "Permission is hereby granted" not in l_text:
                    raise AssertionError(f"Tarball {path.name} has invalid or empty LICENSE")
        except tarfile.TarError as e:
            raise AssertionError(f"Corrupted or invalid tarball package {path.name}: {e}") from e

    elif filename.endswith("-installer.exe") or filename.endswith("setup.exe"):
        # NSIS installer inspection using 7-Zip
        seven_zip = find_7z_binary()
        if not seven_zip:
            raise RuntimeError(
                f"NSIS installer extraction requires 7-Zip (7z) on the runner, but no extractor was found to inspect {path.name}"
            )

        with tempfile.TemporaryDirectory() as tmp_extract:
            proc = subprocess.run([seven_zip, "x", "-y", f"-o{tmp_extract}", str(path)], capture_output=True, text=True)
            if proc.returncode != 0:
                raise AssertionError(f"Failed to extract NSIS installer {path.name} with 7-Zip: {proc.stderr or proc.stdout}")

            extracted_files = {}
            for f in Path(tmp_extract).rglob("*"):
                if f.is_file():
                    extracted_files[f.name.lower()] = f

            if "veilora.exe" not in extracted_files:
                raise AssertionError(f"NSIS installer {path.name} does not package Veilora.exe! Found files: {list(extracted_files.keys())}")
            if "copying.md" not in extracted_files:
                raise AssertionError(f"NSIS installer {path.name} does not package COPYING.md! Found files: {list(extracted_files.keys())}")
            if "license" not in extracted_files:
                raise AssertionError(f"NSIS installer {path.name} does not package LICENSE! Found files: {list(extracted_files.keys())}")

            exe_bytes = extracted_files["veilora.exe"].read_bytes()
            if payloads:
                verify_embedded_payloads(exe_bytes, payloads, path)
            if len(exe_bytes) > 4096:
                verify_windows_executable_resources(exe_bytes, f"{path.name}!Veilora.exe")
            copying_text = extracted_files["copying.md"].read_text(encoding="utf-8", errors="ignore")
            license_text = extracted_files["license"].read_text(encoding="utf-8", errors="ignore")

            if len(copying_text.strip()) < 200 or "Veilora" not in copying_text:
                raise AssertionError(f"NSIS installer {path.name} has invalid or unreadable COPYING.md")
            if len(license_text.strip()) < 200 or "Permission is hereby granted" not in license_text:
                raise AssertionError(f"NSIS installer {path.name} has invalid or unreadable LICENSE")
            if "Apache License" not in copying_text:
                raise AssertionError(f"NSIS installer {path.name} COPYING.md missing SoftEther Apache License notice")
            if "TAP-Windows6" not in copying_text:
                raise AssertionError(f"NSIS installer {path.name} COPYING.md missing TAP-Windows6 notice")

            print(f"       Extracted and verified NSIS payload in {path.name}: Veilora.exe, COPYING.md, LICENSE")

    return res


def verify_packages_directory(
    artifacts_dir: Path,
    expected_artifacts: list[str] | None = None,
    allow_empty: bool = False,
    payloads: tuple[Path, ...] = (),
) -> dict[str, dict[str, str]]:
    print(f"[3/5] Inspecting release package artifacts in {artifacts_dir}...")
    if not artifacts_dir.exists():
        if allow_empty and not expected_artifacts:
            print(f"       Directory {artifacts_dir} does not exist (allow_empty=True).")
            return {}
        raise FileNotFoundError(f"Artifacts directory does not exist: {artifacts_dir}")

    # Collect files in directory (and immediate subdirectories)
    found_files = {}
    for p in artifacts_dir.rglob("*"):
        if p.is_file() and not p.name.startswith("."):
            found_files[p.name] = p

    # Check for expected artifacts if specified
    if expected_artifacts:
        missing = [exp for exp in expected_artifacts if exp not in found_files]
        if missing:
            raise AssertionError(
                f"Release verification FAILED: Missing required artifacts in {artifacts_dir}: {missing}\n"
                f"Found files: {list(found_files.keys())}"
            )

    # Filter to distribution packages
    package_candidates = {}
    for name, p in found_files.items():
        lower = name.lower()
        if "source" in lower or "payload" in lower:
            continue
        if lower.endswith(".zip") or lower.endswith(".tar.gz") or lower.endswith(".tgz") or lower.endswith("-installer.exe") or lower.endswith("setup.exe"):
            package_candidates[name] = p

    if not package_candidates:
        if allow_empty and not expected_artifacts:
            print(f"       Zero packages found in {artifacts_dir} (allow_empty=True).")
            return {}
        raise AssertionError(f"Artifacts directory {artifacts_dir} is completely empty or contains zero packages! Found files: {list(found_files.keys())}")

    verified_packages = {}
    # Inspect every binary distribution package. Any failure must propagate immediately.
    for name, p in package_candidates.items():
        if expected_artifacts and name not in expected_artifacts:
            continue
        info = inspect_single_package(p, payloads)
        verified_packages[name] = info
        print(f"       Verified package {name} [SHA256: {info['sha256'][:16]}...]: PASS")

    print(f"       All {len(verified_packages)} package(s) verified: PASS")
    return verified_packages


# ==============================================================================
# 4. Source Bundle Verification Against Shipped Build Inputs
# ==============================================================================

def verify_source_bundle(
    source_archive: Path,
    root: Path = ROOT,
    expected_arch: str | None = None,
) -> dict[str, str]:
    """Validates finished source bundles against build inputs, lockfile hashes, and scripts."""
    print(f"[4/5] Verifying corresponding source archive: {source_archive.name}...")
    if not source_archive.is_file():
        raise FileNotFoundError(f"Source archive does not exist: {source_archive}")

    lock_path = root / "scripts/vpn-runtime.lock.json"
    prep_path = root / "scripts/prepare-vpn-runtime.py"
    build_script = root / "scripts/build-vpn-source.ps1"

    lock_text = lock_path.read_text(encoding="utf-8")
    lock_data = json.loads(lock_text)

    with zipfile.ZipFile(source_archive, "r") as z:
        names = z.namelist()

        # Check for build-manifest.json
        if "build-manifest.json" in names:
            manifest_bytes = z.read("build-manifest.json")
            manifest = json.loads(manifest_bytes.decode("utf-8"))

            manifest_arch = manifest.get("arch")
            if manifest_arch not in ("amd64", "arm64") or (expected_arch and manifest_arch != expected_arch):
                raise AssertionError(
                    f"Source bundle architecture mismatch in {source_archive.name}: "
                    f"expected {expected_arch}, but manifest specifies {manifest_arch}"
                )

            # Compare lockfile hash recorded in manifest vs actual local lockfile
            manifest_lock_hash = manifest.get("lock_sha256")
            actual_lock_hash = compute_file_sha256(lock_path)
            if manifest_lock_hash != actual_lock_hash:
                raise AssertionError(
                    f"{source_archive.name} manifest records lockfile hash {manifest_lock_hash}, "
                    f"differing from current {actual_lock_hash}"
                )

            # Check build scripts hashes from manifest
            build_scripts = manifest.get("build_scripts", {})
            if "build-vpn-source.ps1" in build_scripts:
                expected_hash = build_scripts["build-vpn-source.ps1"]
                actual_hash = compute_file_sha256(build_script)
                if expected_hash != actual_hash:
                    raise AssertionError(f"{source_archive.name} build-vpn-source.ps1 hash mismatch with manifest: {expected_hash} vs {actual_hash}")
            if "prepare-vpn-runtime.py" in build_scripts:
                expected_hash = build_scripts["prepare-vpn-runtime.py"]
                actual_hash = compute_file_sha256(prep_path)
                if expected_hash != actual_hash:
                    raise AssertionError(f"{source_archive.name} prepare-vpn-runtime.py hash mismatch with manifest: {expected_hash} vs {actual_hash}")

            # Verify runtime payload against binary_payload recorded in manifest
            binary_payloads = manifest.get("binary_payload", {})
            if set(binary_payloads) != {f"windows-{manifest_arch}.zip"}:
                raise AssertionError(f"{source_archive.name}: missing or unexpected runtime payload name")
            for payload_name, expected_hash in binary_payloads.items():
                payload_path = root / "internal/vpn/payload" / payload_name
                if not payload_path.is_file():
                    raise FileNotFoundError(f"Missing runtime payload: {payload_path}")
                actual_payload_hash = compute_file_sha256(payload_path)
                if actual_payload_hash != expected_hash:
                    raise AssertionError(
                        f"{source_archive.name} manifest expects runtime payload {payload_name} hash {expected_hash}, "
                        f"but local payload hash is {actual_payload_hash}"
                    )
                print(f"       Runtime payload {payload_name} verified against source manifest: PASS")

        # Distinguish bundle types
        name_lower = source_archive.name.lower()
        if expected_arch and "softether" in name_lower:
            payload = root / "internal/vpn/payload" / f"windows-{expected_arch}-softether.zip"
            with zipfile.ZipFile(payload) as runtime:
                runtime_manifest = json.loads(runtime.read("manifest.json"))
            expected_hash = runtime_manifest.get("source_archives", {}).get(source_archive.name)
            if expected_hash != compute_file_sha256(source_archive):
                raise AssertionError(f"{source_archive.name}: source archive differs from the embedded SoftEther manifest")

        if "softether-vcpkg" in name_lower:
            # SoftEther vcpkg source bundle
            if not any("ports" in n or "scripts" in n or ".vcpkg" in n or "triplets" in n for n in names):
                raise AssertionError(f"{source_archive.name} does not appear to contain vcpkg port definitions or source tree")
            print(f"       SoftEther vcpkg source bundle contents verified: PASS")

        elif "softether" in name_lower:
            # SoftEther VPN source bundle
            base_names = [Path(n).name for n in names]
            if "LICENSE" not in base_names and "license" not in [n.lower() for n in base_names]:
                raise AssertionError(f"{source_archive.name} missing LICENSE notice")
            license_entry = next(n for n in names if Path(n).name == "LICENSE")
            license_text = z.read(license_entry).decode("utf-8", errors="ignore")
            if "Apache License" not in license_text:
                raise AssertionError(f"{source_archive.name} LICENSE does not state Apache License 2.0")
            print(f"       SoftEther source bundle verified (Apache 2.0 LICENSE confirmed): PASS")

        else:
            # OpenVPN / main VPN source bundle
            if "vpn-runtime.lock.json" not in names:
                raise AssertionError(f"{source_archive.name} missing vpn-runtime.lock.json")
            if "prepare-vpn-runtime.py" not in names:
                raise AssertionError(f"{source_archive.name} missing prepare-vpn-runtime.py")
            if "build-vpn-source.ps1" not in names:
                raise AssertionError(f"{source_archive.name} missing build-vpn-source.ps1")

            # 1. Compare lockfile inside archive with local build lockfile
            archived_lock_bytes = z.read("vpn-runtime.lock.json")
            if compute_sha256(archived_lock_bytes) != compute_file_sha256(lock_path):
                raise AssertionError(
                    f"{source_archive.name} contains a DIFFERENT vpn-runtime.lock.json than the current build inputs!"
                )

            # 2. Compare build scripts
            archived_prep = z.read("prepare-vpn-runtime.py")
            if compute_sha256(archived_prep) != compute_file_sha256(prep_path):
                raise AssertionError(
                    f"{source_archive.name} contains modified or mismatching prepare-vpn-runtime.py!"
                )

            archived_build = z.read("build-vpn-source.ps1")
            if compute_sha256(archived_build) != compute_file_sha256(build_script):
                raise AssertionError(
                    f"{source_archive.name} contains modified or mismatching build-vpn-source.ps1!"
                )

            # 3. Verify each source tarball in the lockfile exists in the source ZIP and matches checksum
            for item in lock_data.get("sources", []):
                s_name = item["name"]
                if s_name not in names:
                    raise AssertionError(f"{source_archive.name} missing locked source payload: {s_name}")
                data = z.read(s_name)
                algo = item.get("algorithm", "sha256")
                actual_hash = hashlib.new(algo, data).hexdigest()
                if actual_hash != item["hash"]:
                    raise AssertionError(
                        f"{source_archive.name} contains corrupted or mismatching {s_name}: "
                        f"expected {item['hash']}, got {actual_hash}"
                    )

            if "build-manifest.json" not in names:
                raise AssertionError(f"{source_archive.name}: missing build-manifest.json")

    archive_sha256 = compute_file_sha256(source_archive)
    print(f"       Source archive {source_archive.name} verified against build inputs [SHA256: {archive_sha256[:16]}...]: PASS")
    return {"path": str(source_archive), "sha256": archive_sha256}


# ==============================================================================
# 5. CLI and Full Verification Workflow
# ==============================================================================

def main():
    parser = argparse.ArgumentParser(description="Veilora Licensing & Release Packaging Compliance Verifier")
    parser.add_argument("--artifacts-dir", type=Path, default=None, help="Directory containing release artifacts to inspect")
    parser.add_argument("--expect-artifacts", nargs="*", default=None, help="Explicit list of artifact names required to pass")
    parser.add_argument("--source-bundle", type=Path, default=None, help="Path to finished source bundle to verify against inputs")
    parser.add_argument("--arch", choices=("amd64", "arm64"), default=None, help="Target architecture (amd64, arm64) to verify against source manifests")
    parser.add_argument("--allow-empty", action="store_true", help="Allow 0 packages if running during non-packaging phases")
    args = parser.parse_args()

    print("=" * 75)
    print("VEILORA RELEASE PACKAGING & SOURCE DISCLOSURE VERIFICATION")
    print("=" * 75)

    # 1. Check notice files vs lockfile
    verify_notices_and_lockfile(ROOT)

    # 2. Check mobile map provenance
    verify_mobile_map_provenance(ROOT)

    # 3. Check packages
    if args.artifacts_dir is not None:
        if not args.artifacts_dir.exists():
            raise FileNotFoundError(f"Requested artifacts directory does not exist: {args.artifacts_dir}")
        payloads = ()
        if args.arch:
            payload_dir = ROOT / "internal/vpn/payload"
            payloads = (payload_dir / f"windows-{args.arch}.zip",)
            if args.arch == "amd64":
                payloads += (payload_dir / "windows-amd64-softether.zip",)
        verify_packages_directory(args.artifacts_dir, expected_artifacts=args.expect_artifacts,
                                  allow_empty=args.allow_empty, payloads=payloads)
    else:
        # Search default candidate directories
        candidate_dirs = [ROOT / "ci-upload/final", ROOT / "output", ROOT / "build/bin"]
        inspected_count = 0
        for d in candidate_dirs:
            if d.exists():
                res = verify_packages_directory(d, expected_artifacts=args.expect_artifacts, allow_empty=True)
                inspected_count += len(res)

        if inspected_count == 0 and not args.allow_empty:
            raise AssertionError("No pre-built distribution packages found. Pass --allow-empty only during unit test phase.")

    # 4. Check source bundle
    if args.source_bundle is not None:
        if not args.source_bundle.exists() or not args.source_bundle.is_file():
            raise FileNotFoundError(f"Requested source bundle not found: {args.source_bundle}")
        verify_source_bundle(args.source_bundle, ROOT, expected_arch=args.arch)
        for name in args.expect_artifacts or []:
            if "softether" in name.lower() and "source" in name.lower():
                verify_source_bundle(args.artifacts_dir / name, ROOT, expected_arch=args.arch)
    else:
        # Auto-discover in standard artifact locations (inspect all source bundles, including SoftEther)
        source_bundles = list(ROOT.glob("ci-upload/final/*source*.zip")) + list(ROOT.glob("output/*source*.zip")) + list(ROOT.glob("build/bin/*source*.zip"))
        for sb in source_bundles:
            if sb.is_file():
                verify_source_bundle(sb, ROOT, expected_arch=args.arch)

    print("=" * 75)
    print("[5/5] ALL PACKAGING AND SOURCE COMPLIANCE CHECKS PASSED.")
    print("=" * 75)


if __name__ == "__main__":
    main()
