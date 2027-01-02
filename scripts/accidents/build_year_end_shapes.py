"""Build municipal map outlines from MLIT 2025 N03, offline with Shapely >=2.1.

Used by build_year_end.py --boundaries N03-20250101_GML.zip
https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2025.html
"""
import hashlib
import json
import math
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

import shapely

EXPECTED_SHA256 = "df20ebf7193e445ef3846b41578068848bb1a79836151cc8c1ec6275cca984a5"
# The six northern municipalities have no NPA coverage. N03 also contains
# prefecture-only areas (XX000 without a municipal code, e.g. reclaimed land).
NO_COVERAGE = {f"{n:05}" for n in range(1695, 1701)}


def boundaries(archive):
    with archive.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != EXPECTED_SHA256:
            raise ValueError("Unexpected MLIT 2025 archive")
    # The reviewed file is feature-per-line and sorted by prefecture.
    # Keep only the current prefecture's geometries in memory.
    pieces = defaultdict(list)
    names = {}
    with ZipFile(archive) as z, z.open("N03-20250101.geojson") as source:
        for line in source:
            if not line.startswith(b'{ "type": "Feature",'):
                continue
            p = json.loads(line.split(b', "geometry":', 1)[0] + b'}')["properties"]
            code = p["N03_007"]
            if code in NO_COVERAGE or code.endswith("000"):
                continue
            if pieces and next(iter(pieces))[:2] != code[:2]:
                yield pieces, names
                pieces, names = defaultdict(list), {}
            # The former northern ward was split across two new wards in 2024.
            if code in ("22138", "22139", "22140"):
                code = "22130"
                p["N03_005"] = None
            names[code] = (p["N03_004"], p["N03_005"])
            pieces[code].append(shapely.from_geojson(line.strip().rstrip(b',')))
    yield pieces, names


def build(archive):
    result = {}
    okinawa = []
    gsi = Path(__file__).resolve().parents[2] / "lib/geocoding/gsi-municipalities.json"
    city_codes = {code[:2] + pair[1]: code for code, pair in json.loads(gsi.read_text(encoding="utf8")).items()}
    for pieces, names in boundaries(archive):
        if next(iter(pieces)).startswith("47"):
            okinawa = [(code, part) for code, parts in pieces.items() for part in parts]
        polygons = []
        for parts in pieces.values():
            # Retain even the smallest municipality, but omit tiny offshore
            # fragments on this schematic map. No counts depend on these paths.
            largest = max(parts, key=lambda p: p.area)
            polygons.append(shapely.union_all([p for p in parts if p is largest or p.area >= 0.000025]))
        west, south, east, north = shapely.total_bounds(polygons)
        scale = math.cos(math.radians((south + north) / 2))

        def project(x, y):
            return round((x - west) * scale * 2000), round((north - y) * 2000)

        tolerance = min(0.005, max(0.0012, (north - south) / 450))
        simplified = shapely.coverage_simplify(polygons, tolerance)
        def outline(code, name, geom):
            parts = shapely.get_parts(geom)
            center = max(parts, key=lambda p: p.area).representative_point()
            path = []
            for polygon in parts:
                for ring in (polygon.exterior, *polygon.interiors):
                    points = [project(x, y) for x, y in list(ring.coords)[:-1]]
                    if len(set(points)) >= 3:
                        path.append('M' + ' '.join(f'{x},{y}' for x, y in points) + 'Z')
            if not path:
                raise ValueError(f"Empty region {code}")
            return {
                "name": name,
                "path": "".join(path),
                "center": project(center.x, center.y),
                "bounds": [*project(geom.bounds[0], geom.bounds[3]), *project(geom.bounds[2], geom.bounds[1])],
            }

        wards = defaultdict(dict)
        for code, geom in zip(pieces, simplified, strict=True):
            if code in result:
                raise ValueError(f"Duplicate region {code}")
            city, ward = names[code]
            result[code] = outline(code, city + (ward or ""), geom)
            if ward:
                result[code]["city"] = city
                wards[city][code] = geom
        # Store a single dissolved outline alongside the first ward. The UI
        # aggregates its counts from wards, never from a duplicated city row.
        for city, group in wards.items():
            first = next(iter(group))
            parent = city_codes[first[:2] + city]
            geometry = shapely.union_all(list(group.values()))
            result[first]["parent"] = dict(code=parent, **outline(parent, city, geometry))
        print(next(iter(pieces))[:2], len(pieces), flush=True)
    if len(result) != 1890:
        raise ValueError(f"Unexpected number of areas: {len(result)}")
    # The NPA's 47995 and 47996 are not current municipality codes. Only
    # these rows use an exact point-in-polygon lookup, before simplification.
    tree = shapely.STRtree([part for _, part in okinawa])

    def resolve_legacy(longitude, latitude):
        matches = tree.query(shapely.Point(longitude, latitude), predicate="intersects")
        codes = {okinawa[i][0] for i in matches}
        if len(codes) != 1:
            raise ValueError("Unresolved historic Okinawa municipality")
        return codes.pop()

    return result, resolve_legacy
