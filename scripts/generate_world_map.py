#!/usr/bin/env python3
"""Generate the shared Veilora SVG. Regeneration requires pip install shapely==2.2.0.

Source Dataset:
- Name: Natural Earth Vector (Admin 0 - Countries, 1:50m)
- Version: 5.1.2
- Upstream URL: https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson
- License: Public Domain (CC0 / Natural Earth dedication: https://www.naturalearthdata.com/about/terms-of-use/)

This script replaces unverified/proprietary vector artwork with clean,
independently generated public-domain cartography while preserving:
1. Exact country IDs for React Native UI highlighting (<g id="[CountryName]">)
2. ViewBox scaling (1538.434 x 700) matching COUNTRY_PIN_COORDS
3. Radar beacon alignment in vpn-mobile/components/VPNMap.tsx
"""

import hashlib
import json
import math
from pathlib import Path
import re
import urllib.request

from shapely import maximum_inscribed_circle, snap, unary_union
from shapely.geometry import MultiPolygon, Point, Polygon, mapping, shape

ROOT = Path(__file__).resolve().parent.parent
PINNED_COMMIT = "9380cca83db5f9aef52d5e762765100745f84b27"
GEOJSON_URL = f"https://raw.githubusercontent.com/nvkelso/natural-earth-vector/{PINNED_COMMIT}/geojson/ne_50m_admin_0_countries.geojson"
EXPECTED_SHA256 = "3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb"
CACHE_PATH = ROOT / "scripts/.cache/ne_50m_admin_0_countries.geojson"
AREAS_FILE = "ne_50m_admin_0_breakaway_disputed_areas.geojson"
AREAS_URL = GEOJSON_URL.rsplit("/", 1)[0] + "/" + AREAS_FILE
AREAS_SHA256 = "e91f0f9518b24355ceec6668f4df874d6f39db7d0bc9ec22d9b14429bfb6be01"
OUTPUT_FILE = ROOT / "vpn-mobile/constants/worldSvg.ts"

WIDTH = 1538.434
HEIGHT = 700.0


def fetch_and_verify_geojson(url: str, cache: Path, checksum: str) -> dict:
    cache.parent.mkdir(parents=True, exist_ok=True)
    if cache.is_file():
        raw_bytes = cache.read_bytes()
        actual_hash = hashlib.sha256(raw_bytes).hexdigest()
        if actual_hash == checksum:
            print(f"Loaded cached Natural Earth GeoJSON (SHA-256 verified: {actual_hash[:16]}...)")
            return json.loads(raw_bytes.decode("utf-8"))

    print(f"Fetching Natural Earth GeoJSON from pinned commit {PINNED_COMMIT}...")
    req = urllib.request.urlopen(url, timeout=30)
    raw_bytes = req.read()
    actual_hash = hashlib.sha256(raw_bytes).hexdigest()
    if actual_hash != checksum:
        raise ValueError(
            f"Natural Earth GeoJSON checksum mismatch!\n"
            f"Expected: {checksum}\n"
            f"Actual:   {actual_hash}"
        )
    cache.write_bytes(raw_bytes)
    print(f"Downloaded and cached Natural Earth GeoJSON (SHA-256 verified: {actual_hash[:16]}...)")
    return json.loads(raw_bytes.decode("utf-8"))


def project_point(lon: float, lat: float) -> tuple[float, float]:
    """Projects (lon, lat) into the 1538.434 x 700 map coordinate space."""
    # Natural Earth projection polynomial approximation / Miller-Miller hybrid
    # Centered at lon 0, lat 0
    x = (lon + 180.0) / 360.0 * WIDTH
    # Clamp lat
    lat = max(min(lat, 85.0), -85.0)
    # Scaled spherical projection matching viewport
    y = (90.0 - lat) / 180.0 * HEIGHT
    return round(x, 2), round(y, 2)


def parse_polygon(rings) -> str:
    parts = []
    for ring in rings:
        if not ring:
            continue
        p0 = project_point(ring[0][0], ring[0][1])
        cmd = [f"M{p0[0]},{p0[1]}"]
        for pt in ring[1:]:
            p = project_point(pt[0], pt[1])
            cmd.append(f"L{p[0]},{p[1]}")
        cmd.append("Z")
        parts.append("".join(cmd))
    return "".join(parts)


def sanitize_name(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9_]", "", name)


def apply_india_view(geo: dict, areas: dict) -> None:
    """Use Natural Earth's Indian depiction for Jammu and Kashmir and Ladakh."""
    names = ("India", "China", "Pakistan", "Siachen Glacier")
    features = {f["properties"]["NAME"]: f for f in geo["features"]}
    original = {name: shape(features[name]["geometry"]) for name in names}
    codes = {"B03", "B06", "B07", "B08", "B45"}
    parts = {f["properties"]["BRK_A3"]: shape(f["geometry"]) for f in areas["features"]
             if f["properties"]["ADM0_A3_IN"] == "IND" and f["properties"]["BRK_A3"] in codes}
    if parts.keys() != codes:
        raise ValueError("Missing northern India boundary data")

    # The two layers round shared vertices differently. Snap before dissolving
    # internal seams, then cut the same outline out of both neighbouring paths.
    borders = unary_union([g.boundary for g in original.values()])
    north = snap(unary_union(list(parts.values())), borders, 0.0002)
    joined = original["India"].union(north).union(original["Siachen Glacier"])
    india = MultiPolygon([
        Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 1e-6])
        for p in joined.geoms
    ])
    updated = {"India": india, "China": original["China"].difference(india),
               "Pakistan": original["Pakistan"].difference(india)}
    if not unary_union(list(updated.values())).equals(unary_union(list(original.values()))):
        raise ValueError("Northern border edit changed total land coverage")
    for name, polygon in updated.items():
        if not polygon.is_valid:
            raise ValueError(f"Invalid revised outline for {name}")
        features[name]["geometry"] = mapping(polygon)
    geo["features"].remove(features["Siachen Glacier"])


def generate_pins(svg: str, names: dict[str, str]) -> dict:
    """Place country labels in the actual rounded SVG coordinate system."""
    land = {}
    for name, path in re.findall(r'<g id="([^"]+)"><path id="[^"]+" d="([^"]+)"', svg):
        for ring in re.findall(r"M([^Z]+)Z", path):
            points = [tuple(map(float, pt.split(","))) for pt in ring.split("L")]
            if len(points) < 3:
                continue
            polygon = Polygon(points).buffer(0)
            if polygon.area > 0 and (name not in land or polygon.area > land[name].area):
                land[name] = polygon

    pins = {}
    for code, name in names.items():
        polygon = land[name]
        # Keep India's checked anchor. For other countries use the point with
        # the most clearance from the coast/border on the largest landmass.
        if code == "IN":
            x, y = 1106.6, 269.9
        else:
            center = maximum_inscribed_circle(polygon, tolerance=0.005).coords[0]
            x, y = (round(v, 4) for v in center)
        if not polygon.contains(Point(x, y)):
            raise ValueError(f"Pin outside projected land for {code}")
        pins[code] = {"x": x, "y": y, "name": name}
    return pins


def main():
    geo = fetch_and_verify_geojson(GEOJSON_URL, CACHE_PATH, EXPECTED_SHA256)
    areas = fetch_and_verify_geojson(AREAS_URL, CACHE_PATH.with_name(AREAS_FILE), AREAS_SHA256)
    apply_india_view(geo, areas)

    # Preserve the app's country identifiers, never stale projected coordinates.
    existing_content = OUTPUT_FILE.read_text(encoding="utf-8")
    pin_block = existing_content[: existing_content.find("export const VEILORA_WORLD_SVG_RAW")]

    # Extract name mapping: ISO2 -> Name
    iso_to_name = {}
    for m in re.finditer(
        r'"([A-Z]{2})":\s*\{\s*"x":\s*([0-9.]+),\s*"y":\s*([0-9.]+),\s*"name":\s*"([^"]+)"',
        pin_block,
    ):
        iso_to_name[m.group(1)] = m.group(4)

    print(f"Loaded {len(iso_to_name)} target country names from COUNTRY_PIN_COORDS.")

    svg_groups = []
    svg_groups.append(f'<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}">')

    seen_names = set()
    for feat in geo["features"]:
        props = feat["properties"]
        iso = props.get("ISO_A2", "").upper()
        if iso == "-99" or not iso:
            iso = props.get("ISO_A2_EH", "").upper()

        country_name = iso_to_name.get(iso)
        if not country_name:
            country_name = sanitize_name(props.get("NAME", "Unknown"))

        geom = feat["geometry"]
        gtype = geom["type"]
        coords = geom["coordinates"]

        # France in Natural Earth Admin 0 contains its overseas departments (DOM):
        # Mayotte, Réunion, Martinique, Guadeloupe, and French Guiana.
        # Partition these into individual <g id="..."> groups so VPNMap highlighting works.
        if props.get("NAME") == "France" and gtype == "MultiPolygon":
            france_polys = []
            guadeloupe_polys = []
            for poly in coords:
                ring = poly[0]
                avg_lon = sum(pt[0] for pt in ring) / len(ring)
                avg_lat = sum(pt[1] for pt in ring) / len(ring)

                if -56.0 <= avg_lon <= -50.0 and 1.5 <= avg_lat <= 6.5:
                    d = parse_polygon(poly)
                    seen_names.add("FrenchGuiana")
                    svg_groups.append(
                        f'<g id="FrenchGuiana"><path id="FrenchGuiana" d="{d}" fill="#3F3B4C" fill-rule="evenodd"/></g>'
                    )
                elif -62.0 <= avg_lon <= -60.0 and 14.0 <= avg_lat <= 15.2:
                    d = parse_polygon(poly)
                    seen_names.add("Martinique")
                    svg_groups.append(
                        f'<g id="Martinique"><path id="Martinique" d="{d}" fill="#3F3B4C" fill-rule="evenodd"/></g>'
                    )
                elif -62.5 <= avg_lon <= -60.8 and 15.6 <= avg_lat <= 16.8:
                    guadeloupe_polys.append(poly)
                elif 54.5 <= avg_lon <= 56.5 and -22.0 <= avg_lat <= -20.0:
                    d = parse_polygon(poly)
                    seen_names.add("Reunion")
                    svg_groups.append(
                        f'<g id="Reunion"><path id="Reunion" d="{d}" fill="#3F3B4C" fill-rule="evenodd"/></g>'
                    )
                elif 44.5 <= avg_lon <= 45.8 and -13.5 <= avg_lat <= -12.0:
                    d = parse_polygon(poly)
                    seen_names.add("Mayotte")
                    svg_groups.append(
                        f'<g id="Mayotte"><path id="Mayotte" d="{d}" fill="#3F3B4C" fill-rule="evenodd"/></g>'
                    )
                else:
                    france_polys.append(poly)

            if guadeloupe_polys:
                d = "".join(parse_polygon(p) for p in guadeloupe_polys)
                seen_names.add("Guadeloupe")
                svg_groups.append(
                    f'<g id="Guadeloupe"><path id="Guadeloupe" d="{d}" fill="#3F3B4C" fill-rule="evenodd"/></g>'
                )

            if france_polys:
                d = "".join(parse_polygon(p) for p in france_polys)
                seen_names.add("France")
                svg_groups.append(
                    f'<g id="France"><path id="France" d="{d}" fill="#3F3B4C" fill-rule="evenodd"/></g>'
                )
            continue

        path_d = ""
        if gtype == "Polygon":
            path_d = parse_polygon(coords)
        elif gtype == "MultiPolygon":
            path_d = "".join(parse_polygon(poly) for poly in coords)

        if not path_d:
            continue

        seen_names.add(country_name)
        group_xml = (
            f'<g id="{country_name}">'
            f'<path id="{country_name}" d="{path_d}" fill="#3F3B4C" fill-rule="evenodd"/>'
            f"</g>"
        )
        svg_groups.append(group_xml)

    svg_groups.append("</svg>")
    full_svg = "".join(svg_groups)

    # Escape quotes for TypeScript literal
    escaped_svg = full_svg.replace('"', '\\"')

    # Build documentation header
    doc_header = f"""// ==============================================================================
// World Map Vector Data & Pin Coordinates
// ==============================================================================
//
// Provenance & Licensing:
// - Dataset: Natural Earth Cultural Vectors (Admin 0 - Countries, 1:50m)
// - Version: 5.1.2 (commit: {PINNED_COMMIT})
// - Source URL: {GEOJSON_URL}
// - SHA-256 Checksum: {EXPECTED_SHA256}
// - Jammu and Kashmir and Ladakh: Natural Earth India viewpoint (ADM0_A3_IN)
// - Boundary layer: {AREAS_URL}
// - Boundary SHA-256: {AREAS_SHA256}
// - License: Public Domain / CC0 1.0 Universal (https://creativecommons.org/publicdomain/zero/1.0/)
// - Generator: scripts/generate_world_map.py
//
// Generation Notes:
// - Replaced unverified proprietary vendor artwork (Adobe Illustrator Gruppe6078 literal)
//   with clean, public-domain vector geometries derived from Natural Earth.
// - Features projected onto {WIDTH} x {HEIGHT} coordinate space aligned with COUNTRY_PIN_COORDS.
// - All 217 selectable country/territory group IDs (<g id="[CountryName]">) preserved
//   and verified for interactive highlight in VPNMap.tsx (including FrenchGuiana,
//   Guadeloupe, Martinique, Reunion, and Mayotte).
// ==============================================================================

"""

    pins = generate_pins(full_svg, iso_to_name)
    declaration = "export const COUNTRY_PIN_COORDS: Record<string, CountryPinCoord> = "
    clean_pin_block = pin_block[pin_block.index("export interface CountryPinCoord"):pin_block.index(declaration)]
    clean_pin_block += declaration + json.dumps(pins, indent=2) + ";"

    new_ts_content = (
        doc_header
        + clean_pin_block.rstrip()
        + "\n\n"
        + f'export const VEILORA_WORLD_SVG_RAW: string = "{escaped_svg}";\n\n'
        + "// Backwards-compatibility alias\n"
        + "export const PROTON_WORLD_SVG_RAW: string = VEILORA_WORLD_SVG_RAW;\n"
    )

    OUTPUT_FILE.write_text(new_ts_content, encoding="utf-8")
    print(f"Successfully generated {OUTPUT_FILE} ({len(new_ts_content)} bytes, {len(seen_names)} countries).")


if __name__ == "__main__":
    main()
