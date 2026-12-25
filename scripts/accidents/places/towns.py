"""国勢調査(2020年)の町丁・字等の境界で、場所の町名と、かかっている市区町村を調べる。"""
import re
import struct
import zipfile
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import MultiPolygon, Polygon

WATER = '8154'  # 水面調査区

# 浜松市は 2024年1月に7区を3区へ再編した。旧北区だけは、三方原地区が中央区、そのほかが浜名区に分かれた
HAMAMATSU_MIKATAHARA = {'初生町', '三方原町', '東三方町', '豊岡町', '三幸町', '大原町', '根洗町'}
HAMAMATSU_WARDS = {22131: 22138, 22132: 22138, 22133: 22138, 22134: 22138, 22136: 22139, 22137: 22140}
HAMAMATSU_NORTH = 22135
HAMAMATSU_OLD = (*HAMAMATSU_WARDS, HAMAMATSU_NORTH)

_DIGITS = {digit: number for number, digit in enumerate('〇一二三四五六七八九')}


def current_area(code: int, town: str) -> int:
    """2020年の市区町村の番号を、いまの番号にする"""
    if code == HAMAMATSU_NORTH:
        return 22138 if town in HAMAMATSU_MIKATAHARA else 22139
    return HAMAMATSU_WARDS.get(code, code)


def town_label(name: str) -> str:
    """「大工町一丁目」を「大工町1丁目」にする(ふだんの住所の書き方)"""
    def number(match: re.Match) -> str:
        tens, _, ones = match[1].rpartition('十')
        value = _DIGITS.get(ones, 0) + ((_DIGITS.get(tens, 1) if tens else 1) * 10 if '十' in match[1] else 0)
        return f'{value}丁目'
    return re.sub(r'([一二三四五六七八九十]+)丁目$', number, name.strip())


def _records(raw: bytes) -> list[dict[str, str]]:
    count, header, size = struct.unpack('<IHH', raw[4:12])
    columns, at = [], 32
    while raw[at] != 0x0D:
        columns.append((raw[at:at + 11].split(b'\0')[0].decode('ascii'), raw[at + 16]))
        at += 32
    records = []
    for row in range(count):
        at, record = header + row * size + 1, {}
        for name, width in columns:
            record[name] = raw[at:at + width].decode('cp932').strip()
            at += width
        records.append(record)
    return records


def _polygons(raw: bytes) -> list[shapely.Geometry | None]:
    at, result = 100, []
    while at < len(raw):
        length = struct.unpack('>i', raw[at + 4:at + 8])[0] * 2
        body, at = raw[at + 8:at + 8 + length], at + 8 + length
        kind = struct.unpack('<i', body[:4])[0]
        if kind == 0:
            result.append(None)
            continue
        if kind != 5:
            raise ValueError(f'面ではない形です: {kind}')
        parts, points = struct.unpack('<ii', body[36:44])
        starts = [*struct.unpack(f'<{parts}i', body[44:44 + 4 * parts]), points]
        vertices = np.frombuffer(body, dtype='<f8', count=points * 2, offset=44 + 4 * parts).reshape(-1, 2)
        rings = [vertices[a:b] for a, b in zip(starts, starts[1:]) if b - a >= 4]
        # 時計回りが外がわ、反時計回りが穴
        turn = [float((ring[:-1, 0] * ring[1:, 1] - ring[1:, 0] * ring[:-1, 1]).sum()) for ring in rings]
        shape = shapely.make_valid(MultiPolygon([Polygon(ring) for ring, value in zip(rings, turn) if value < 0]))
        for ring, value in zip(rings, turn):
            if value > 0:
                shape = shape.difference(shapely.make_valid(Polygon(ring)))
        result.append(shape)
    return result


@dataclass(frozen=True)
class TownMatch:
    """場所ごとの町名と市区町村(いまの番号)"""
    town: list[str]
    area: np.ndarray           # 中心が入る市区町村。どこにも入らなければ 0
    touching: list[set[int]]   # 半径の円がかかる市区町村


def match_towns(folder: Path, latitude: np.ndarray, longitude: np.ndarray, radius: float) -> TownMatch:
    count = len(latitude)
    town, area = [''] * count, np.zeros(count, dtype=np.int64)
    touching: list[set[int]] = [set() for _ in range(count)]
    # 町の形の外にある場所の、いちばん近い町(離れぐあい・町名・市区町村)
    nearest: dict[int, tuple[float, str, int]] = {}
    points = shapely.points(longitude, latitude)

    def circles(places: np.ndarray) -> np.ndarray:
        # その緯度での経度の長さに合わせて、横にのばした円
        turn = np.linspace(0, 2 * np.pi, 16, endpoint=False)
        lat, lon = latitude[places], longitude[places]
        wide = radius / 111_320 / np.cos(np.radians(lat))
        return shapely.polygons(np.stack([lon[:, None] + np.cos(turn) * wide[:, None], lat[:, None] + np.sin(turn) * radius / 110_950], axis=2))

    files = sorted(folder.glob('t[0-9][0-9].zip'))
    if len(files) != 47:
        raise ValueError(f'町丁・字等の境界は47都道府県ぶん必要です: {len(files)}')
    for path in files:
        archive = zipfile.ZipFile(path)
        names = {Path(name).suffix: name for name in archive.namelist()}
        records, shapes = _records(archive.read(names['.dbf'])), _polygons(archive.read(names['.shp']))
        if len(records) != len(shapes):
            raise ValueError(f'{path.name}: 属性と形の数が違います')
        kept = [(record, shape) for record, shape in zip(records, shapes) if shape is not None and not shape.is_empty]
        labels = [town_label(record['S_NAME']) if record['HCODE'] != WATER else '' for record, _ in kept]
        codes = np.array([current_area(int(record['PREF'] + record['CITY']), record['S_NAME']) for record, _ in kept], dtype=np.int64)
        tree = STRtree([shape for _, shape in kept])
        west, south, east, north = shapely.total_bounds(tree.geometries)
        near = np.flatnonzero((longitude > west - 0.006) & (longitude < east + 0.006) & (latitude > south - 0.006) & (latitude < north + 0.006))
        if not len(near):
            continue
        found, polygons = tree.query(points[near], predicate='intersects')
        for place, index in zip(near[found], polygons):
            if not area[place] or (not town[place] and labels[index]):
                town[place], area[place] = labels[index], codes[index]
        found, polygons = tree.query(circles(near), predicate='intersects')
        for place, index in zip(near[found], polygons):
            touching[place].add(int(codes[index]))
        outside = near[area[near] == 0]
        if len(outside):
            (found, index), distance = tree.query_nearest(points[outside], max_distance=0.005, return_distance=True, all_matches=False)
            for place, polygon, gap in zip(outside[found].tolist(), index, distance.tolist()):
                if gap < nearest.get(place, (np.inf,))[0]:
                    nearest[place] = (gap, labels[polygon], int(codes[polygon]))
    # 橋・埋立地など、どの町の形にも入らない場所は、いちばん近い町(約500mまで)で呼ぶ
    for place in np.flatnonzero(area == 0).tolist():
        if place in nearest:
            _, town[place], code = nearest[place]
            touching[place].add(code)
    return TownMatch(town, area, touching)
