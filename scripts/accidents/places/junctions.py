"""OpenStreetMap の交差点名・踏切名から、場所の名前と「どの交差点の、どちらへ何m」を決める。"""
import json
import re
import unicodedata
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

from .grouping import to_metric

SAME_JUNCTION_METERS = 150.0   # 同じ名前の点がこれより近ければ、1つの交差点とみなす
HINT_METERS = 400.0
_JAPANESE = re.compile(r'[぀-ヿ㐀-鿿々]')
# 信号機の種類や番号など、場所の名前ではないもの
_NOT_A_NAME = re.compile(r'信号機?$|^信号|押し?ボタン|感応|歩行者用|歩車分離|時差式|^交差点$|横断歩道$|^踏切$|^無名|不明')


@dataclass(frozen=True)
class Junctions:
    names: list[str]
    crossing: np.ndarray    # 踏切か
    position: np.ndarray    # 代表点の xyz
    latitude: np.ndarray
    longitude: np.ndarray
    node_xyz: np.ndarray    # 点ごとの xyz(大きな交差点には同じ名前の点がいくつもある)
    node_owner: np.ndarray


def clean_name(raw: str) -> str:
    """名前として使えなければ空にする。「交差点」は画面でつけるので、ここでは外す(「730交差点」→「730」)"""
    name = unicodedata.normalize('NFKC', raw)
    name = next((part.strip() for part in re.split(r'[;/|]', name) if part.strip()), '')
    name = re.sub(r'\([^()]*\)$', '', name).strip()
    if not _JAPANESE.search(name) or _NOT_A_NAME.search(name):
        return ''
    name = re.sub(r'交差点$', '', name).strip()
    return name if len(name) <= 20 else ''


def load_junctions(folder: Path) -> tuple[Junctions, str]:
    points: dict[tuple[str, bool], dict[str, tuple[float, float]]] = defaultdict(dict)
    stamps = []
    for path in sorted(folder.glob('*.json')):
        box = json.loads(path.read_text(encoding='utf-8'))
        stamps.append(box['timestamp'])
        for key, raw, is_crossing, lat, lon in box['points']:
            if name := clean_name(raw):
                points[name, is_crossing][key] = (lat, lon)
    names, crossing, latitude, longitude, node_at, node_owner = [], [], [], [], [], []
    for (name, is_crossing), nodes in sorted(points.items()):
        at = np.array([nodes[key] for key in sorted(nodes)])
        xyz = to_metric(at[:, 0], at[:, 1])
        group = np.arange(len(at))
        for a, b in sorted(cKDTree(xyz).query_pairs(SAME_JUNCTION_METERS)):
            group[group == group[b]] = group[a]
        for value in np.unique(group):
            members = at[group == value]
            node_owner.extend([len(names)] * len(members))
            node_at.append(members)
            names.append(name)
            crossing.append(is_crossing)
            latitude.append(members[:, 0].mean())
            longitude.append(members[:, 1].mean())
    latitude, longitude, nodes = np.array(latitude), np.array(longitude), np.concatenate(node_at)
    return Junctions(names, np.array(crossing), to_metric(latitude, longitude), latitude, longitude,
                     to_metric(nodes[:, 0], nodes[:, 1]), np.array(node_owner)), min(stamps)


@dataclass(frozen=True)
class NameMatch:
    own: np.ndarray             # その場所の名前になる交差点。なければ -1
    hint: np.ndarray            # 目じるしの交差点。なければ -1
    hint_direction: np.ndarray  # 目じるしから見た向き。0 = 北、時計回りに 0〜7
    hint_meters: np.ndarray


def match_junctions(junctions: Junctions, latitude: np.ndarray, longitude: np.ndarray, is_intersection: np.ndarray, is_crossing: np.ndarray, radius: float) -> NameMatch:
    """場所は件数の多い順に並んでいること。1つの交差点の名前は、いちばん件数の多い場所だけが名のる"""
    count = len(latitude)
    centers = to_metric(latitude, longitude)
    own = np.full(count, -1, dtype=np.int64)
    taken: set[int] = set()
    for place, nodes in enumerate(cKDTree(junctions.node_xyz).query_ball_point(centers, radius)):
        if not nodes or not (is_intersection[place] or is_crossing[place]):
            continue
        gap = np.linalg.norm(junctions.node_xyz[nodes] - centers[place], axis=1)
        for node in np.array(nodes)[np.argsort(gap, kind='stable')]:
            junction = int(junctions.node_owner[node])
            if junctions.crossing[junction] == is_crossing[place] and junction not in taken:
                own[place] = junction
                taken.add(junction)
                break
    signals = np.flatnonzero(~junctions.crossing)
    distance, index = cKDTree(junctions.position[signals]).query(centers, distance_upper_bound=HINT_METERS)
    hint = np.where(np.isfinite(distance) & (own < 0), signals[np.minimum(index, len(signals) - 1)], -1)
    meters = np.where(hint >= 0, distance, 0)
    north = (latitude - junctions.latitude[hint]) * 110_950
    east = (longitude - junctions.longitude[hint]) * 111_320 * np.cos(np.radians(latitude))
    direction = np.round(np.degrees(np.arctan2(east, north)) / 45).astype(np.int64) % 8
    return NameMatch(own, hint, np.where(hint >= 0, direction, 0), np.round(meters).astype(np.int64))
