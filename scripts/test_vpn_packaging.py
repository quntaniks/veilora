"""Headless packaging tests; fixture PE files are data and are never executed."""
import hashlib
import importlib.util
import json
import re
from pathlib import Path
import struct
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location("vpn_packaging", Path(__file__).with_name("prepare-vpn-runtime.py"))
packaging = importlib.util.module_from_spec(spec)
spec.loader.exec_module(packaging)

spec_comp = importlib.util.spec_from_file_location("verify_compliance", Path(__file__).with_name("verify-packaging-compliance.py"))
compliance = importlib.util.module_from_spec(spec_comp)
spec_comp.loader.exec_module(compliance)


def path_contains(path, x, y):
    # Count horizontal ray crossings across all rings, matching SVG even-odd fill.
    crossings = 0
    for ring in re.findall(r"M([^Z]+)Z", path):
        points = [tuple(map(float, point.split(","))) for point in ring.split("L")]
        for (ax, ay), (bx, by) in zip(points, points[1:] + points[:1]):
            if (ay > y) != (by > y) and x < ax + (y - ay) * (bx - ax) / (by - ay):
                crossings += 1
    return crossings % 2


class PackagingTests(unittest.TestCase):
    def fixture(self, root):
        (root / "source-build.json").write_text(json.dumps({"engine": "openvpn", "arch": "amd64", "commit": "fixture"}))
        pe = bytearray(128)
        pe[:2] = b"MZ"
        struct.pack_into("<I", pe, 60, 64)
        pe[64:68] = b"PE\x00\x00"
        struct.pack_into("<H", pe, 68, 0x8664)
        for name in ("openvpn.exe", "tapctl.exe", "vcruntime140.dll"):
            (root / name).write_bytes(pe)

    def test_requires_matching_source_provenance(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.fixture(root)
            with self.assertRaisesRegex(RuntimeError, "provenance"):
                packaging.collect_runtime(root, "amd64", "different-revision")

    def test_rejects_wrong_machine_type(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.fixture(root)
            data = bytearray((root / "tapctl.exe").read_bytes())
            struct.pack_into("<H", data, 68, 0xAA64)
            (root / "tapctl.exe").write_bytes(data)
            with self.assertRaisesRegex(RuntimeError, "architecture"):
                packaging.collect_runtime(root, "amd64", "fixture")

    def test_accepts_arm64_hybrid_runtime(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.fixture(root)
            root.joinpath("source-build.json").write_text(
                json.dumps({"engine": "openvpn", "arch": "arm64", "commit": "fixture"})
            )
            for name in ("openvpn.exe", "tapctl.exe", "vcruntime140.dll"):
                data = bytearray((root / name).read_bytes())
                struct.pack_into("<H", data, 68, packaging.MACHINE_ARM64X)
                (root / name).write_bytes(data)

            result = packaging.collect_runtime(root, "arm64", "fixture")
            self.assertIn("vcruntime140.dll", result)

    def test_accepts_amd64_vcruntime140_1_for_arm64(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.fixture(root)
            root.joinpath("source-build.json").write_text(
                json.dumps({"engine": "openvpn", "arch": "arm64", "commit": "fixture"})
            )
            for name in ("openvpn.exe", "tapctl.exe", "vcruntime140.dll"):
                data = bytearray((root / name).read_bytes())
                struct.pack_into("<H", data, 68, packaging.MACHINE_ARM64)
                (root / name).write_bytes(data)
            extra = root / "vcruntime140_1.dll"
            data = bytearray((root / "vcruntime140.dll").read_bytes())
            struct.pack_into("<H", data, 68, packaging.MACHINE_AMD64)
            extra.write_bytes(data)

            result = packaging.collect_runtime(root, "arm64", "fixture")
            self.assertIn("vcruntime140_1.dll", result)

    def test_collects_binaries_and_notices_without_installer(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.fixture(root)
            (root / "licenses").mkdir()
            (root / "licenses/copyright.txt").write_text("fixture license")
            (root / "setup.exe").write_bytes(b"must not be packaged")
            result = packaging.collect_runtime(root, "amd64", "fixture")
            self.assertIn("licenses/copyright.txt", result)
            self.assertIn("openvpn.exe", result)
            self.assertNotIn("setup.exe", result)

    def softether_fixture(self, root):
        (root / "source-build.json").write_text(
            json.dumps({"engine": "softether", "arch": "amd64", "commit": "fixture"})
        )
        pe = bytearray(128)
        pe[:2] = b"MZ"
        struct.pack_into("<I", pe, 60, 64)
        pe[64:68] = b"PE\x00\x00"
        struct.pack_into("<H", pe, 68, packaging.MACHINE_AMD64)
        (root / "vpnclient.exe").write_bytes(pe)
        (root / "vpncmd.exe").write_bytes(pe)
        (root / "vpndrvinst.exe").write_bytes(pe)
        (root / "hamcore.se2").write_bytes(b"fixture hamcore")
        (root / "licenses").mkdir()
        (root / "licenses/LICENSE").write_text("fixture license")

    def test_collects_softether_runtime_separately(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.softether_fixture(root)
            result = packaging.collect_softether_runtime(root, "amd64", "fixture")
            self.assertIn("vpnclient.exe", result)
            self.assertIn("vpncmd.exe", result)
            self.assertIn("vpndrvinst.exe", result)
            self.assertIn("hamcore.se2", result)
            self.assertIn("licenses/LICENSE", result)

    def test_rejects_softether_wrong_provenance_or_architecture(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.softether_fixture(root)
            with self.assertRaisesRegex(RuntimeError, "provenance"):
                packaging.collect_softether_runtime(root, "amd64", "different")
            with self.assertRaisesRegex(RuntimeError, "only for AMD64"):
                packaging.collect_softether_runtime(root, "arm64", "fixture")

    def test_rejects_softether_missing_file_or_wrong_pe(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.softether_fixture(root)
            (root / "vpncmd.exe").unlink()
            with self.assertRaisesRegex(RuntimeError, "missing vpncmd.exe"):
                packaging.collect_softether_runtime(root, "amd64", "fixture")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.softether_fixture(root)
            data = bytearray((root / "vpnclient.exe").read_bytes())
            struct.pack_into("<H", data, 68, packaging.MACHINE_ARM64)
            (root / "vpnclient.exe").write_bytes(data)
            with self.assertRaisesRegex(RuntimeError, "architecture"):
                packaging.collect_softether_runtime(root, "amd64", "fixture")

    def test_validate_cached_bundle_rejects_stale_or_installed_local(self):
        with tempfile.TemporaryDirectory() as tmp:
            bundle = Path(tmp) / "bundle.zip"
            payload = b"binary"
            manifest = {
                "engine": "openvpn",
                "arch": "amd64",
                "provenance": "source-built",
                "commit": "commit-a",
                "vcpkg_commit": "vcpkg-a",
                "lock_sha256": "lock-a",
                "files": {"openvpn.exe": hashlib.sha256(payload).hexdigest()},
            }
            with zipfile.ZipFile(bundle, "w") as z:
                z.writestr("openvpn.exe", payload)
                z.writestr("manifest.json", json.dumps(manifest))

            ok, _ = packaging.validate_cached_bundle(bundle, "openvpn", "amd64", "commit-a", "vcpkg-a", "lock-a")
            self.assertTrue(ok)

            ok, reason = packaging.validate_cached_bundle(bundle, "openvpn", "amd64", "commit-b", "vcpkg-a", "lock-a")
            self.assertFalse(ok)
            self.assertIn("commit", reason)

            manifest["provenance"] = "installed-local"
            with zipfile.ZipFile(bundle, "w") as z:
                z.writestr("openvpn.exe", payload)
                z.writestr("manifest.json", json.dumps(manifest))
            ok, reason = packaging.validate_cached_bundle(bundle, "openvpn", "amd64", "commit-a", "vcpkg-a", "lock-a")
            self.assertFalse(ok)
            self.assertIn("source-built", reason)

    def test_lockfile_and_copying_notices_alignment(self):
        root = Path(__file__).resolve().parent.parent
        lock_path = root / "scripts/vpn-runtime.lock.json"
        copying_path = root / "COPYING.md"
        eula_path = root / "build/windows/installer/resources/eula.txt"

        self.assertTrue(lock_path.exists(), "scripts/vpn-runtime.lock.json must exist")
        self.assertTrue(copying_path.exists(), "COPYING.md must exist")
        self.assertTrue(eula_path.exists(), "eula.txt must exist")

        with open(lock_path, "r", encoding="utf-8") as f:
            lock = json.load(f)

        # Extract TAP version from lockfile (e.g., "9.27.0")
        tap_entry = next((s for s in lock.get("sources", []) if "tap-windows6" in s.get("name", "")), None)
        self.assertIsNotNone(tap_entry, "TAP driver source entry missing in lockfile")
        tap_version = tap_entry["name"].replace("tap-windows6-", "").replace(".tar.gz", "")

        copying_text = copying_path.read_text(encoding="utf-8")
        eula_text = eula_path.read_text(encoding="utf-8")

        # 1. Assert TAP version in COPYING.md matches lockfile exactly
        self.assertIn(
            f"### TAP-Windows6 Driver\n- **Version**: {tap_version}",
            copying_text,
            f"COPYING.md must specify TAP-Windows6 Driver version {tap_version} matching lockfile",
        )
        self.assertNotIn(
            "Version: 9.24.7",
            copying_text,
            "COPYING.md must not reference stale TAP version 9.24.7",
        )

        # 2. Assert SoftEther is documented as Apache License 2.0 in COPYING.md and EULA
        self.assertIn(
            "Apache License 2.0 (Apache-2.0)",
            copying_text,
            "COPYING.md must document SoftEther as Apache License 2.0",
        )
        self.assertNotIn(
            "SoftEther VPN Client is distributed as an independent bundled runtime binary (`vpnclient.exe`, `vpncmd.exe`, `vpndrvinst.exe`).\n- **Upstream Version**: 5.2.5190 (Developer Edition)\n- **License**: GNU General Public License version 2 (GPLv2).",
            copying_text,
            "COPYING.md must not mislabel SoftEther as GPLv2",
        )
        self.assertIn(
            "Apache License, Version 2.0 (Apache-2.0)",
            eula_text,
            "eula.txt must document SoftEther as Apache License 2.0",
        )
        self.assertIn(
            f"TAP-Windows6 Driver (v{tap_version})",
            eula_text,
            f"eula.txt must specify TAP-Windows6 Driver v{tap_version}",
        )

    def test_mobile_map_structural_integrity_and_clean_provenance(self):
        """Structural test: parses SVG XML, verifies geometry, country groups, and rejection of proprietary tags."""
        import xml.etree.ElementTree as ET
        import re

        root = Path(__file__).resolve().parent.parent
        world_svg_path = root / "vpn-mobile/constants/worldSvg.ts"
        self.assertTrue(world_svg_path.exists(), "worldSvg.ts must exist")
        content = world_svg_path.read_text(encoding="utf-8")

        # 1. Assert documented public-domain metadata
        self.assertIn("Natural Earth Cultural Vectors", content)
        self.assertIn("5.1.2", content)
        self.assertIn("Public Domain / CC0", content)

        # 2. Extract raw SVG literal and parse XML
        idx = content.find("export const VEILORA_WORLD_SVG_RAW")
        self.assertNotEqual(idx, -1, "VEILORA_WORLD_SVG_RAW must be exported")
        raw_svg_block = content[idx:]

        m = re.search(r'"(<svg[\s\S]+</svg>)"', raw_svg_block)
        self.assertIsNotNone(m, "Valid SVG literal must be present in worldSvg.ts")
        svg_content = m.group(1).replace('\\"', '"')

        # 3. Assert proprietary Adobe Illustrator/Proton tags are ABSENT
        self.assertNotIn("Gruppe6078", svg_content, "Proprietary Illustrator Gruppe6078 must not be in SVG")
        self.assertNotIn("Gruppe6077", svg_content, "Proprietary Illustrator Gruppe6077 must not be in SVG")

        # 4. Assert valid XML structure
        tree = ET.fromstring(svg_content)
        self.assertTrue(tree.tag.endswith("svg"), "Root element must be svg")

        # 5. Assert country group IDs matching COUNTRY_PIN_COORDS
        groups = {el.attrib.get("id") for el in tree.findall(".//{http://www.w3.org/2000/svg}g") if "id" in el.attrib}
        for expected in ("UnitedStatesofAmerica", "Germany", "Japan", "Australia", "UnitedKingdom", "France"):
            self.assertIn(expected, groups, f"Country group <g id='{expected}'> must exist in SVG")

    def test_verify_packages_fails_on_empty_directory(self):
        """Regression test: release verification must fail if artifact directory is empty."""
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            with self.assertRaisesRegex(AssertionError, "completely empty"):
                compliance.verify_packages_directory(tmp_path, allow_empty=False)

    def test_verify_packages_fails_on_missing_notices(self):
        """Regression test: release verification must fail if an archive is missing COPYING.md or LICENSE."""
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            pkg_zip = tmp_path / "Veilora_windows_amd64.zip"
            # Package with executable only, missing notices
            with zipfile.ZipFile(pkg_zip, "w") as z:
                z.writestr("Veilora.exe", b"MZ dummy binary")

            with self.assertRaisesRegex(AssertionError, "missing COPYING.md"):
                compliance.verify_packages_directory(tmp_path, allow_empty=False)

            # Package with COPYING.md but missing LICENSE
            with zipfile.ZipFile(pkg_zip, "w") as z:
                z.writestr("Veilora.exe", b"MZ dummy binary")
                z.writestr("COPYING.md", "Veilora is distributed under the MIT license.\n" * 10)

            with self.assertRaisesRegex(AssertionError, "missing LICENSE"):
                compliance.verify_packages_directory(tmp_path, allow_empty=False)

    def test_verify_packages_fails_on_missing_expected_artifact(self):
        """Regression test: release verification must fail if an expected artifact is absent."""
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            pkg_zip = tmp_path / "Veilora_windows_amd64.zip"
            with zipfile.ZipFile(pkg_zip, "w") as z:
                z.writestr("Veilora.exe", b"MZ dummy binary")
                z.writestr("COPYING.md", "Veilora notice text\n" * 15)
                z.writestr("LICENSE", "Permission is hereby granted\n" * 15)

            # Requesting an artifact that was not produced
            expected = ["Veilora_windows_amd64.zip", "Veilora-amd64-installer.exe"]
            with self.assertRaisesRegex(AssertionError, "Missing required artifacts"):
                compliance.verify_packages_directory(tmp_path, expected_artifacts=expected)

    def test_verify_source_bundle_detects_tampered_or_substituted_bundle(self):
        """Regression test: substituting a source bundle from another build or corrupting lockfile is detected."""
        root = Path(__file__).resolve().parent.parent
        lock_path = root / "scripts/vpn-runtime.lock.json"
        prep_path = root / "scripts/prepare-vpn-runtime.py"
        build_path = root / "scripts/build-vpn-source.ps1"

        lock_data = json.loads(lock_path.read_text(encoding="utf-8"))

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            source_zip = tmp_path / "Veilora-vpn-sources.zip"

            # 1. Build a valid fixture source archive
            with zipfile.ZipFile(source_zip, "w") as z:
                z.write(lock_path, "vpn-runtime.lock.json")
                z.write(prep_path, "prepare-vpn-runtime.py")
                z.write(build_path, "build-vpn-source.ps1")
                z.writestr("README.md", "fixture doc")
                for item in lock_data.get("sources", []):
                    # Write dummy source with correct hash
                    algo = item.get("algorithm", "sha256")
                    expected_hash = item["hash"]
                    # If we write b'wrong', hash will mismatch
                    # Create payload matching expected hash using synthetic lookup or mock
                    # Here write matching payload
                    content = b"fixture-source-content"
                    z.writestr(item["name"], content)

            # Test hash mismatch on source content
            with self.assertRaisesRegex(AssertionError, "corrupted or mismatching"):
                compliance.verify_source_bundle(source_zip, root)

            # 2. Test substitute lockfile (from another build)
            with zipfile.ZipFile(source_zip, "w") as z:
                z.writestr("vpn-runtime.lock.json", json.dumps({"sources": [{"name": "alien.tar.gz", "hash": "bad"}]}))
                z.write(prep_path, "prepare-vpn-runtime.py")
                z.write(build_path, "build-vpn-source.ps1")

            with self.assertRaisesRegex(AssertionError, "DIFFERENT vpn-runtime.lock.json"):
                compliance.verify_source_bundle(source_zip, root)

            # 3. Test tampered build script
            with zipfile.ZipFile(source_zip, "w") as z:
                z.write(lock_path, "vpn-runtime.lock.json")
                z.writestr("prepare-vpn-runtime.py", b"# tampered script from another build")
                z.write(build_path, "build-vpn-source.ps1")

            with self.assertRaisesRegex(AssertionError, "modified or mismatching prepare-vpn-runtime.py"):
                compliance.verify_source_bundle(source_zip, root)


    def test_india_pin_and_northern_border(self):
        import re

        source = Path(__file__).resolve().parents[1] / "vpn-mobile/constants/worldSvg.ts"
        content = source.read_text(encoding="utf-8")
        pin = json.loads(re.search(r'"IN":\s*(\{[^}]+\})', content).group(1))
        self.assertEqual(pin["name"], "India")
        x, y = pin["x"], pin["y"]
        svg = content.replace('\\"', '"')
        self.assertNotIn('<g id="SiachenGlacier">', svg)
        paths = dict(re.findall(r'<g id="(India|China|Pakistan)"><path id="[^"]+" d="([^"]+)"', svg))

        self.assertTrue(path_contains(paths["India"], x, y))
        for place, lon, lat, expected in [
            ("Jammu", 74.86, 32.73, "India"), ("Srinagar", 74.8, 34.08, "India"),
            ("Leh", 77.58, 34.16, "India"), ("Gilgit", 74.31, 35.92, "India"),
            ("Muzaffarabad", 73.47, 34.37, "India"), ("Siachen", 77.15, 35.42, "India"),
            ("Shaksgam", 76.45, 35.95, "India"), ("Aksai Chin", 79.4, 35.1, "India"),
            ("Islamabad", 73.05, 33.69, "Pakistan"), ("Kashgar", 75.99, 39.47, "China"),
        ]:
            with self.subTest(place=place):
                x, y = (lon + 180) * 1538.434 / 360, (90 - lat) * 700 / 180
                self.assertEqual([k for k, path in paths.items() if path_contains(path, x, y)], [expected])

    def test_mobile_map_all_217_pins_resolve_to_svg_geometry(self):
        """Verifies that all 217 selectable pins in COUNTRY_PIN_COORDS resolve to SVG geometry."""
        root = Path(__file__).resolve().parent.parent
        world_svg_path = root / "vpn-mobile/constants/worldSvg.ts"
        content = world_svg_path.read_text(encoding="utf-8")

        # 1. Extract pin coordinates
        import re
        pins = re.findall(
            r'"([A-Z]{2})":\s*\{\s*"x":\s*([0-9.]+),\s*"y":\s*([0-9.]+),\s*"name":\s*"([^"]+)"\s*\}',
            content,
        )
        self.assertEqual(len(pins), 217, "COUNTRY_PIN_COORDS must contain exactly 217 selectable pins")

        # 2. Extract and unescape SVG
        idx = content.find("export const VEILORA_WORLD_SVG_RAW")
        self.assertNotEqual(idx, -1, "VEILORA_WORLD_SVG_RAW must be exported")
        raw_svg_block = content[idx:]
        unescaped_svg = raw_svg_block.replace('\\"', '"')

        g_ids = set(re.findall(r'<g id="([^"]+)"', unescaped_svg))

        # 3. Assert all 217 pins resolve to a <g id="..."> in the SVG
        unresolved = [(code, name) for code, x, y, name in pins if name not in g_ids]
        self.assertEqual(
            len(unresolved),
            0,
            f"All 217 pins must resolve to SVG geometry! Unresolved ({len(unresolved)}): {unresolved}",
        )

        # A matching ID alone cannot detect pins left in a different projection.
        paths = {}
        for name, path in re.findall(r'<g id="([^"]+)"><path id="[^"]+" d="([^"]+)"', unescaped_svg):
            paths.setdefault(name, []).append(path)
        for code, x, y, name in pins:
            with self.subTest(code=code):
                self.assertTrue(
                    any(path_contains(path, float(x), float(y)) for path in paths[name]),
                    f"{code} pin ({x}, {y}) is outside {name}",
                )

        # 4. Explicitly assert the five overseas regions and France exist
        for target in ("FrenchGuiana", "Guadeloupe", "Martinique", "Reunion", "Mayotte", "France"):
            self.assertIn(target, g_ids, f"Overseas territory <g id='{target}'> must exist in SVG")

    def test_cli_exit_codes_independently(self):
        """Asserts the actual CLI exit codes for packaging compliance across all cases."""
        import subprocess
        import sys

        root = Path(__file__).resolve().parent.parent
        cli = str(root / "scripts/verify-packaging-compliance.py")

        # Case 1: Existing empty directory with --allow-empty -> exit 0
        with tempfile.TemporaryDirectory() as td:
            res1 = subprocess.run(
                [sys.executable, cli, "--artifacts-dir", td, "--allow-empty"],
                capture_output=True,
                text=True,
            )
            self.assertEqual(res1.returncode, 0, f"Empty dir with --allow-empty must exit 0: {res1.stderr}")

        # Case 2: Existing empty directory without --allow-empty -> nonzero
        with tempfile.TemporaryDirectory() as td:
            res2 = subprocess.run(
                [sys.executable, cli, "--artifacts-dir", td],
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(res2.returncode, 0, "Empty dir without --allow-empty must fail (exit nonzero)")

        # Case 3: Corrupt ZIP with --allow-empty -> nonzero, naming the ZIP
        with tempfile.TemporaryDirectory() as td:
            bad_zip = Path(td) / "corrupt_pkg.zip"
            bad_zip.write_bytes(b"not a valid zip file content")
            res3 = subprocess.run(
                [sys.executable, cli, "--artifacts-dir", td, "--allow-empty"],
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(res3.returncode, 0, "Corrupt ZIP must fail even with --allow-empty")
            self.assertIn(
                "corrupt_pkg.zip",
                res3.stderr + res3.stdout,
                "Error output must name the corrupted ZIP file",
            )

        # Case 4: Missing --source-bundle with --allow-empty -> nonzero, naming the missing file
        missing_bundle = "non_existent_source_bundle.zip"
        res4 = subprocess.run(
            [sys.executable, cli, "--allow-empty", "--source-bundle", missing_bundle],
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(res4.returncode, 0, "Missing requested source bundle must exit nonzero")
        self.assertIn(
            missing_bundle,
            res4.stderr + res4.stdout,
            "Error output must name the missing source bundle file",
        )

        # Case 5: Corrupt ZIP plus missing requested source -> nonzero
        with tempfile.TemporaryDirectory() as td:
            bad_zip = Path(td) / "broken_package.zip"
            bad_zip.write_bytes(b"bad zip bytes")
            res5 = subprocess.run(
                [sys.executable, cli, "--artifacts-dir", td, "--source-bundle", missing_bundle, "--allow-empty"],
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(res5.returncode, 0, "Corrupt ZIP + missing source must exit nonzero")

    def test_packaged_executable_requires_exact_runtime_payload(self):
        with tempfile.TemporaryDirectory() as tmp:
            payload = Path(tmp) / "windows-amd64.zip"
            payload.write_bytes(b"runtime from this build")
            package = Path(tmp) / "portable.zip"
            compliance.verify_embedded_payloads(b"MZ" + payload.read_bytes(), (payload,), package)
            with self.assertRaisesRegex(AssertionError, "missing the exact runtime"):
                compliance.verify_embedded_payloads(b"MZruntime from another build", (payload,), package)

    def test_verify_source_bundle_detects_architecture_swap(self):
        """Regression test: swapping otherwise valid AMD64 and ARM64 source bundles is detected."""
        root = Path(__file__).resolve().parent.parent
        lock_path = root / "scripts/vpn-runtime.lock.json"
        prep_path = root / "scripts/prepare-vpn-runtime.py"
        build_path = root / "scripts/build-vpn-source.ps1"
        lock_sha = compliance.compute_file_sha256(lock_path)

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            arm64_bundle = tmp_path / "Veilora-vpn-sources-arm64.zip"

            manifest_arm64 = {
                "engine": "openvpn",
                "arch": "arm64",
                "lock_sha256": lock_sha,
                "build_scripts": {
                    "build-vpn-source.ps1": compliance.compute_file_sha256(build_path),
                    "prepare-vpn-runtime.py": compliance.compute_file_sha256(prep_path),
                    "vpn-runtime.lock.json": lock_sha,
                },
                "sources": {},
                "binary_payload": {},
            }

            with zipfile.ZipFile(arm64_bundle, "w") as z:
                z.write(lock_path, "vpn-runtime.lock.json")
                z.write(prep_path, "prepare-vpn-runtime.py")
                z.write(build_path, "build-vpn-source.ps1")
                z.writestr("build-manifest.json", json.dumps(manifest_arm64, indent=2))

            # Verifying arm64 bundle when amd64 is expected must raise AssertionError
            with self.assertRaisesRegex(AssertionError, "architecture mismatch"):
                compliance.verify_source_bundle(arm64_bundle, root, expected_arch="amd64")

    def test_nsis_installer_inspection_requires_extractor_and_notices(self):
        """Regression test: NSIS installer inspection requires 7-Zip extractor and verifies notices."""
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            dummy_installer = tmp_path / "Veilora-amd64-installer.exe"
            dummy_installer.write_bytes(b"MZ\x00\x00NSIS_DUMMY_BINARY")

            # 1. Missing extractor test: when find_7z_binary returns None, must raise RuntimeError
            orig_find = compliance.find_7z_binary
            try:
                compliance.find_7z_binary = lambda: None
                with self.assertRaisesRegex(RuntimeError, "extraction requires 7-Zip"):
                    compliance.inspect_single_package(dummy_installer)
            finally:
                compliance.find_7z_binary = orig_find

            # 2. Corrupt or unextractable installer with 7-Zip must raise AssertionError
            seven_zip = compliance.find_7z_binary()
            if seven_zip:
                with self.assertRaises(AssertionError):
                    compliance.inspect_single_package(dummy_installer)


if __name__ == "__main__":
    unittest.main()
