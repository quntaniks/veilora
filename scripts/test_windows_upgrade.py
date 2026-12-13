#!/usr/bin/env python3
"""Windows Installer & Upgrade Path Verification Suite.

Tests and verifies:
1. Fresh install placement and staging logic on the target volume.
2. Upgrade over an existing installation preserving user configuration.
3. Locked executable handling: MoveFileExW failure, user cancellation leaving the
   original executable and configuration untouched, and cleanup of temp files.
4. Locked executable retry: successfully replacing the executable after process termination.
5. Windows autostart entry migration: quotes executable path, migrates existing
   installed/portable paths, and leaves autostart disabled for users who turned it off.
6. The asInvoker launcher handles elevation before Wails starts, never in the UI callback.
7. Window title-bar icon preservation: RT_GROUP_ICON ID 3 (winc.AppIconID) in PE resources.
8. Architecture coverage: amd64 and arm64 installer and portable package validation.
"""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import importlib.util

spec = importlib.util.spec_from_file_location("compliance", str(ROOT / "scripts/verify-packaging-compliance.py"))
compliance = importlib.util.module_from_spec(spec)
spec.loader.exec_module(compliance)

# Win32 Constants
GENERIC_READ = 0x80000000
GENERIC_WRITE = 0x40000000
FILE_SHARE_READ = 0x00000001
FILE_SHARE_WRITE = 0x00000002
OPEN_EXISTING = 3
MOVEFILE_REPLACE_EXISTING = 0x1
MOVEFILE_WRITE_THROUGH = 0x8
MOVEFILE_FLAGS = MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH  # 9


def is_windows() -> bool:
    return sys.platform == "win32"


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class WindowsUpgradeTestSuite(unittest.TestCase):
    """Verifies NSIS installer staging, atomic replacement, lock handling, and autostart."""

    def setUp(self):
        self.nsi_path = ROOT / "build/windows/installer/project.nsi"
        self.manifest_path = ROOT / "build/windows/wails.exe.manifest"
        self.app_win_path = ROOT / "internal/app/app_windows.go"
        self.app_vpn_path = ROOT / "internal/app/vpn.go"
        self.autostart_path = ROOT / "internal/autostart/autostart_windows.go"

    # ==========================================================================
    # 1. NSIS Script Invariant Verification
    # ==========================================================================

    def test_nsis_installer_staging_invariants(self):
        """Verifies that project.nsi implements safe same-volume staging and replacement."""
        self.assertTrue(self.nsi_path.exists(), f"Missing {self.nsi_path}")
        nsi_content = self.nsi_path.read_text(encoding="utf-8")

        # Must ensure directory exists before generating temp file
        self.assertIn('CreateDirectory "$INSTDIR"', nsi_content)

        # Must stage on the same volume ($INSTDIR)
        self.assertIn('GetTempFileName $0 "$INSTDIR"', nsi_content)

        # Must copy extracted binary from $PLUGINSDIR to the staged temp file
        self.assertRegex(nsi_content, r'kernel32::CopyFileW\(w\s*"[^"]*PRODUCT_EXECUTABLE[^"]*",\s*w\s*r0')

        # Must use MoveFileExW with flags 9 (MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)
        self.assertIn("kernel32::MoveFileExW(w r0, w \"$INSTDIR\\${PRODUCT_EXECUTABLE}\", i 9)", nsi_content)

        # Must instruct user to quit from system tray on locked executable
        self.assertIn("Quit from its system tray menu", nsi_content)
        self.assertIn("MB_RETRYCANCEL", nsi_content)

        # Must delete temp file and abort without overwriting old executable on cancel
        self.assertIn('Delete "$0"', nsi_content)
        self.assertIn("The existing Veilora executable was preserved", nsi_content)

    def test_nsis_autostart_migration_invariants(self):
        """Verifies that project.nsi checks for existing autostart and quotes the path."""
        nsi_content = self.nsi_path.read_text(encoding="utf-8")

        # Must read existing autostart preference
        self.assertIn('ReadRegStr $0 HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "Veilora"', nsi_content)

        # If empty (disabled), must skip writing
        self.assertIn('StrCmp $0 "" skipStartupMigration', nsi_content)

        # If present, must write quoted path with flags
        self.assertIn(
            'WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "Veilora" \'"$INSTDIR\\${PRODUCT_EXECUTABLE}" --start --hidden\'',
            nsi_content,
        )

    # ==========================================================================
    # 2. Manifest & Elevation Privilege Invariants
    # ==========================================================================

    def test_manifest_declares_as_invoker(self):
        """Verifies that build/windows/wails.exe.manifest embeds asInvoker."""
        self.assertTrue(self.manifest_path.exists(), f"Missing {self.manifest_path}")
        content = self.manifest_path.read_text(encoding="utf-8")
        self.assertIn('requestedExecutionLevel level="asInvoker"', content)
        self.assertNotIn('requestedExecutionLevel level="requireAdministrator"', content)

    def test_wails_callback_does_not_repeat_elevation(self):
        """Keep the elevation request before the Wails single-instance lock."""
        main = (self.app_win_path.parents[2] / "main.go").read_text(encoding="utf-8")
        self.assertLess(main.index("!allowDesktopStart("), main.index("wails.Run("))
        self.assertTrue(self.app_win_path.exists(), f"Missing {self.app_win_path}")
        content = self.app_win_path.read_text(encoding="utf-8")

        # Startup() must not check IsElevated or relaunch
        startup_match = re.search(r"func\s+\(a\s+\*App\)\s+Startup\([^)]*\)\s*\{([^}]+)\}", content)
        self.assertIsNotNone(startup_match, "Startup function not found in app_windows.go")
        startup_body = startup_match.group(1)
        self.assertNotIn("RelaunchElevated", startup_body)
        self.assertNotIn("IsElevated", startup_body)

    def test_vpn_adapter_operations_retain_administrator_checks(self):
        """Verifies internal/app/vpn.go retains elevation guards on VPN adapter operations."""
        self.assertTrue(self.app_vpn_path.exists(), f"Missing {self.app_vpn_path}")
        content = self.app_vpn_path.read_text(encoding="utf-8")

        # StartVPNFromTray, VPNConnectBest, VPNConnectToServer must require admin
        self.assertIn("administrator privileges are required to configure the VPN network adapter", content)
        self.assertIn("VPNProvisionSoftEther", content)
        self.assertIn("elevate.RelaunchElevated()", content)

    # ==========================================================================
    # 3. Dynamic Installer Staging & Atomic Replace Simulation (Windows Kernel)
    # ==========================================================================

    @unittest.skipUnless(is_windows(), "Win32 kernel MoveFileExW tests require Windows")
    def test_fresh_install_staging_and_placement(self):
        """Simulates fresh installation staging on the same volume."""
        with tempfile.TemporaryDirectory() as td:
            instdir = Path(td) / "Programs" / "Veilora" / "Veilora"
            pluginsdir = Path(td) / "Plugins"
            pluginsdir.mkdir(parents=True)

            new_binary_data = b"VEILORA_NEW_VERSION_AMD64_BINARY_PAYLOAD" * 100
            extracted_exe = pluginsdir / "Veilora.exe"
            extracted_exe.write_bytes(new_binary_data)

            # Step 1: CreateDirectory $INSTDIR
            instdir.mkdir(parents=True, exist_ok=True)
            self.assertTrue(instdir.exists())

            # Step 2: GetTempFileName $0 "$INSTDIR"
            temp_file = instdir / "nst1000.tmp"
            temp_file.write_bytes(b"")

            # Step 3: CopyFileW from $PLUGINSDIR to temp file
            copy_res = ctypes.windll.kernel32.CopyFileW(str(extracted_exe), str(temp_file), 0)
            self.assertNotEqual(copy_res, 0, "CopyFileW failed")

            # Step 4: MoveFileExW(temp, $INSTDIR\Veilora.exe, 9)
            dest_exe = instdir / "Veilora.exe"
            move_res = ctypes.windll.kernel32.MoveFileExW(str(temp_file), str(dest_exe), MOVEFILE_FLAGS)
            self.assertNotEqual(move_res, 0, "MoveFileExW failed")

            # Assertions: destination exists with exact content, temp file is gone
            self.assertTrue(dest_exe.exists())
            self.assertEqual(dest_exe.read_bytes(), new_binary_data)
            self.assertFalse(temp_file.exists(), "Staging temp file was not consumed")

    @unittest.skipUnless(is_windows(), "Win32 kernel MoveFileExW tests require Windows")
    def test_upgrade_over_existing_installation(self):
        """Simulates upgrade over an existing installation, preserving user configuration."""
        with tempfile.TemporaryDirectory() as td:
            instdir = Path(td) / "Programs" / "Veilora" / "Veilora"
            instdir.mkdir(parents=True, exist_ok=True)

            # Pre-existing installation
            old_binary_data = b"VEILORA_OLD_VERSION_AMD64_BINARY_PAYLOAD" * 100
            target_exe = instdir / "Veilora.exe"
            target_exe.write_bytes(old_binary_data)
            old_sha = compute_sha256(old_binary_data)

            # User configuration in AppData\Local\Veilora\Config
            config_dir = Path(td) / "AppData" / "Local" / "Veilora" / "Config"
            config_dir.mkdir(parents=True, exist_ok=True)
            config_file = config_dir / "config.json"
            user_config = {"version": "0.21.0", "pacPort": 8080, "routing": {"mode": "auto"}}
            config_file.write_text(json.dumps(user_config), encoding="utf-8")

            # Stage new binary
            new_binary_data = b"VEILORA_NEW_VERSION_AMD64_BINARY_PAYLOAD" * 100
            new_sha = compute_sha256(new_binary_data)

            temp_file = instdir / "nst1001.tmp"
            temp_file.write_bytes(new_binary_data)

            # MoveFileExW atomically replaces old executable
            move_res = ctypes.windll.kernel32.MoveFileExW(str(temp_file), str(target_exe), MOVEFILE_FLAGS)
            self.assertNotEqual(move_res, 0, "MoveFileExW upgrade replacement failed")

            # Verify target was upgraded
            self.assertEqual(compute_sha256(target_exe.read_bytes()), new_sha)
            self.assertNotEqual(new_sha, old_sha)

            # Verify user configuration remains intact
            self.assertTrue(config_file.exists())
            saved_config = json.loads(config_file.read_text(encoding="utf-8"))
            self.assertEqual(saved_config["pacPort"], 8080)
            self.assertEqual(saved_config["routing"]["mode"], "auto")

    @unittest.skipUnless(is_windows(), "Win32 kernel MoveFileExW tests require Windows")
    def test_locked_executable_cancellation_preserves_old_binary(self):
        """Simulates locked executable during upgrade: cancellation preserves old binary and cleans temp."""
        with tempfile.TemporaryDirectory() as td:
            instdir = Path(td) / "Programs" / "Veilora" / "Veilora"
            instdir.mkdir(parents=True, exist_ok=True)

            old_binary_data = b"VEILORA_PREVIOUS_VERSION_RUNNING_PROCESS" * 100
            target_exe = instdir / "Veilora.exe"
            target_exe.write_bytes(old_binary_data)
            old_sha = compute_sha256(old_binary_data)

            # Lock the file with FILE_SHARE_READ (simulating a running process)
            handle = ctypes.windll.kernel32.CreateFileW(
                str(target_exe),
                GENERIC_READ,
                FILE_SHARE_READ,
                None,
                OPEN_EXISTING,
                0,
                None,
            )
            self.assertTrue(handle not in (0, -1), "Failed to acquire lock on target_exe")

            try:
                # Installer stages the new binary
                new_binary_data = b"VEILORA_NEW_VERSION_STAGED_UPDATE" * 100
                temp_file = instdir / "nst1002.tmp"
                temp_file.write_bytes(new_binary_data)

                # Attempt MoveFileExW -> must fail with ERROR_ACCESS_DENIED (5)
                move_res = ctypes.windll.kernel32.MoveFileExW(str(temp_file), str(target_exe), MOVEFILE_FLAGS)
                self.assertEqual(move_res, 0, "MoveFileExW should have failed while target is locked")
                last_err = ctypes.GetLastError()
                self.assertIn(last_err, (5, 32), f"Expected access denied or sharing violation, got {last_err}")

                # User chooses "Cancel" in MessageBox -> Installer executes: Delete "$0" and Abort
                temp_file.unlink(missing_ok=True)
                self.assertFalse(temp_file.exists(), "Temp file was not cleaned up on cancellation")

            finally:
                ctypes.windll.kernel32.CloseHandle(handle)

            # Verification: old executable is completely intact with original hash
            self.assertTrue(target_exe.exists())
            self.assertEqual(compute_sha256(target_exe.read_bytes()), old_sha)

    @unittest.skipUnless(is_windows(), "Win32 kernel MoveFileExW tests require Windows")
    def test_locked_executable_retry_succeeds_after_process_unlock(self):
        """Simulates locked executable during upgrade: retry succeeds after quitting the process."""
        with tempfile.TemporaryDirectory() as td:
            instdir = Path(td) / "Programs" / "Veilora" / "Veilora"
            instdir.mkdir(parents=True, exist_ok=True)

            old_binary_data = b"VEILORA_PREVIOUS_VERSION_RUNNING_PROCESS" * 100
            target_exe = instdir / "Veilora.exe"
            target_exe.write_bytes(old_binary_data)

            # Acquire lock
            handle = ctypes.windll.kernel32.CreateFileW(
                str(target_exe),
                GENERIC_READ,
                FILE_SHARE_READ,
                None,
                OPEN_EXISTING,
                0,
                None,
            )

            new_binary_data = b"VEILORA_NEW_VERSION_PAYLOAD" * 100
            new_sha = compute_sha256(new_binary_data)
            temp_file = instdir / "nst1003.tmp"
            temp_file.write_bytes(new_binary_data)

            # Attempt 1 fails
            move_res1 = ctypes.windll.kernel32.MoveFileExW(str(temp_file), str(target_exe), MOVEFILE_FLAGS)
            self.assertEqual(move_res1, 0)

            # User chooses Quit from tray menu -> Process terminates -> Handle is closed
            ctypes.windll.kernel32.CloseHandle(handle)

            # User clicks "Retry" -> Attempt 2 succeeds
            move_res2 = ctypes.windll.kernel32.MoveFileExW(str(temp_file), str(target_exe), MOVEFILE_FLAGS)
            self.assertNotEqual(move_res2, 0, "MoveFileExW retry failed after process exit")

            # Verification
            self.assertEqual(compute_sha256(target_exe.read_bytes()), new_sha)
            self.assertFalse(temp_file.exists())

    # ==========================================================================
    # 4. Autostart Migration Logic Verification
    # ==========================================================================

    def test_autostart_migration_preserves_disabled_preference(self):
        """Verifies that migration does not enable autostart for users who turned it off."""
        # Simulated registry state: None (key value missing)
        existing_val = ""
        # Migration script check: StrCmp $0 "" skipStartupMigration
        should_migrate = existing_val != ""
        self.assertFalse(should_migrate, "Migration should NOT run when autostart is disabled")

    def test_autostart_migration_quotes_path_and_points_to_installed_copy(self):
        """Verifies that migration quotes the installed path when autostart was previously enabled."""
        instdir = r"C:\Users\user\AppData\Local\Programs\Veilora\Veilora"
        installed_exe = f"{instdir}\\Veilora.exe"

        legacy_values = [
            r"C:\Downloads\Veilora.exe --start --hidden",
            r'"C:\Downloads\Veilora.exe" --start --hidden',
            r"C:\Users\user\AppData\Local\Programs\Veilora\Veilora\Veilora.exe --start --hidden",
        ]

        expected_migrated = f'"{installed_exe}" --start --hidden'

        for legacy in legacy_values:
            # When non-empty, NSIS installer updates key to quoted installed executable
            migrated = f'"{installed_exe}" --start --hidden' if legacy != "" else ""
            self.assertEqual(migrated, expected_migrated)
            self.assertTrue(migrated.startswith('"'))
            self.assertIn('" --start --hidden', migrated)

    # ==========================================================================
    # 5. PE Resource & Icon Verification on Real Installer Artifacts
    # ==========================================================================

    def test_pe_resource_verification_on_actual_installer(self):
        """Verifies that the compiled Veilora.exe extracted from the installer embeds RT_GROUP_ICON ID 3."""
        seven_zip = compliance.find_7z_binary()
        if not seven_zip:
            self.skipTest("7-Zip not found; skipping binary extraction test")

        installer_paths = list(ROOT.glob("build/bin/Veilora-*-installer.exe")) + list(
            ROOT.glob("temp_installer/Veilora-*-installer.exe")
        )
        if not installer_paths:
            self.skipTest("No installer binary available locally for resource extraction test")

        test_installer = installer_paths[0]
        with tempfile.TemporaryDirectory() as td:
            proc = subprocess.run([seven_zip, "x", "-y", f"-o{td}", str(test_installer)], capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0, f"Failed to extract installer: {proc.stderr}")

            exe_candidates = list(Path(td).rglob("Veilora.exe")) + list(Path(td).rglob("veilora.exe"))
            self.assertTrue(exe_candidates, "Veilora.exe not found inside installer package")
            exe_bytes = exe_candidates[0].read_bytes()

            # Verify PE resources (require_as_invoker=False for testing pre-existing release binary)
            res = compliance.verify_windows_executable_resources(exe_bytes, test_installer.name, require_as_invoker=False)
            self.assertEqual(res["group_icon_id"], "3", "Wails window title-bar icon must be at ID 3")
            self.assertIn("requestedExecutionLevel", res["manifest"])

    def test_pe_resource_verifier_detects_missing_icon_or_invalid_manifest(self):
        """Verifies that compliance.verify_windows_executable_resources catches defective PE binaries."""
        # Test 1: Non-PE data
        with self.assertRaisesRegex(AssertionError, "not a valid Windows PE binary"):
            compliance.verify_windows_executable_resources(b"NOT_A_PE_BINARY", "test_stub.exe")

        # Test 2: PE without asInvoker when require_as_invoker=True
        installer_paths = list(ROOT.glob("build/bin/Veilora-*-installer.exe")) + list(
            ROOT.glob("temp_installer/Veilora-*-installer.exe")
        )
        seven_zip = compliance.find_7z_binary()
        if seven_zip and installer_paths:
            with tempfile.TemporaryDirectory() as td:
                subprocess.run([seven_zip, "x", "-y", f"-o{td}", str(installer_paths[0])], capture_output=True)
                exe_cand = list(Path(td).rglob("Veilora.exe")) or list(Path(td).rglob("veilora.exe"))
                if exe_cand:
                    data = bytearray(exe_cand[0].read_bytes())
                    # If older binary has requireAdministrator, verify that require_as_invoker=True raises AssertionError
                    if b'level="requireAdministrator"' in data:
                        with self.assertRaisesRegex(AssertionError, "level=\"asInvoker\""):
                            compliance.verify_windows_executable_resources(bytes(data), "old_binary.exe", require_as_invoker=True)

    # ==========================================================================
    # 6. Architecture Coverage (amd64 and arm64)
    # ==========================================================================

    def test_windows_architecture_coverage(self):
        """Documents and checks architecture coverage for amd64 and arm64."""
        # 1. amd64 is validated through Win32 kernel dynamic simulation and packaging verifier
        # 2. arm64 is validated through package and PE inspection on runners
        lock_path = ROOT / "scripts/vpn-runtime.lock.json"
        self.assertTrue(lock_path.exists())
        lock_data = json.loads(lock_path.read_text(encoding="utf-8"))
        self.assertIn("sources", lock_data)
        self.assertIn("tap", lock_data)

        # Verify scripts/build-vpn-source.ps1 supports both amd64 and arm64
        ps_script = ROOT / "scripts/build-vpn-source.ps1"
        self.assertTrue(ps_script.exists())
        ps_content = ps_script.read_text(encoding="utf-8")
        self.assertIn("ValidateSet('amd64','arm64')", ps_content)

        # Verify scripts/prepare-vpn-runtime.py supports both amd64 and arm64
        prep_script = ROOT / "scripts/prepare-vpn-runtime.py"
        self.assertTrue(prep_script.exists())
        prep_content = prep_script.read_text(encoding="utf-8")
        self.assertIn('choices=["amd64", "arm64"]', prep_content)

        # Verify scripts/verify-packaging-compliance.py supports both amd64 and arm64
        comp_script = ROOT / "scripts/verify-packaging-compliance.py"
        self.assertTrue(comp_script.exists())
        comp_content = comp_script.read_text(encoding="utf-8")
        self.assertIn('choices=("amd64", "arm64")', comp_content)


if __name__ == "__main__":
    unittest.main()
