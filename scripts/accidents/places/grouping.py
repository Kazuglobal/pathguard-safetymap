"""近くで起きた事故を「場所」にまとめる。1件の事故は、多くても1つの場所にしか入れない。

手順(警察庁の事故多発地点解析ツールの「距離グループ」と同じ考え方):
  1. それぞれの事故を中心に、半径30m以内の件数を数える
  2. いちばん多い中心を1つの場所にして、その中の事故を取りのぞく
  3. 残った事故だけで数え直して、2 をくり返す
数え直すので、となり合う場所で同じ事故を二重に数えない。
"""
import heapq
from array import array

import numpy as np
from scipy.spatial import cKDTree

RADIUS_METERS = 30.0
MINIMUM = 2

EQUATOR, FLATTENING = 6_378_137.0, 1 / 298.257222101  # GRS80(日本の測地系)


def to_metric(latitude: np.ndarray, longitude: np.ndarray) -> np.ndarray:
    """緯度・経度を、だ円体の上の xyz(m)にする。数十mの距離は、直線でも道のりとの差が 0.01mm もない"""
    phi, lam = np.radians(latitude), np.radians(longitude)
    e2 = FLATTENING * (2 - FLATTENING)
    normal = EQUATOR / np.sqrt(1 - e2 * np.sin(phi) ** 2)
    return np.column_stack([normal * np.cos(phi) * np.cos(lam), normal * np.cos(phi) * np.sin(lam), normal * (1 - e2) * np.sin(phi)])


def group_places(latitude: np.ndarray, longitude: np.ndarray, radius: float = RADIUS_METERS, minimum: int = MINIMUM) -> tuple[np.ndarray, np.ndarray]:
    """(事故ごとの場所の番号。どこにも入らなければ -1, 場所ごとの中心になった事故の番号)を返す"""
    count = len(latitude)
    # CSV の並び順で結果が変わらないように、位置の順に並べてから計算する
    order = np.lexsort((longitude, latitude))
    points = to_metric(latitude[order], longitude[order])
    pairs = cKDTree(points).query_pairs(radius, output_type='ndarray')
    squared = ((points[pairs[:, 0]] - points[pairs[:, 1]]) ** 2).sum(axis=1)
    degree = np.bincount(pairs.ravel(), minlength=count)
    # 件数が同じなら、まわりの事故により近い(まん中にある)方を中心にする
    spread = (np.bincount(pairs[:, 0], squared, count) + np.bincount(pairs[:, 1], squared, count)) / np.maximum(degree, 1)

    source = np.concatenate([pairs[:, 0], pairs[:, 1]])
    target = np.concatenate([pairs[:, 1], pairs[:, 0]])
    by_source = np.argsort(source, kind='stable')
    # 数百万件を Python の list で持つと1GB近くになるので、詰めた配列で持つ
    start = array('i', np.searchsorted(source[by_source], np.arange(count + 1)).astype(np.int32).tobytes())
    neighbor = array('i', target[by_source].astype(np.int32).tobytes())
    del points, pairs, squared, source, target, by_source

    left = (degree + 1).tolist()
    spread = np.round(spread, 3).tolist()
    place = [-1] * count
    centers: list[int] = []
    heap = [(-left[i], spread[i], i) for i in range(count) if left[i] >= minimum]
    heapq.heapify(heap)
    while heap:
        negative, closeness, i = heapq.heappop(heap)
        if place[i] >= 0:
            continue
        if left[i] != -negative:  # まわりの事故が先に別の場所へ入った。いまの件数で並べ直す
            if left[i] >= minimum:
                heapq.heappush(heap, (-left[i], closeness, i))
            continue
        members = [i, *(j for j in neighbor[start[i]:start[i + 1]] if place[j] < 0)]
        for j in members:
            place[j] = len(centers)
            for k in neighbor[start[j]:start[j + 1]]:
                left[k] -= 1
        centers.append(i)

    result = np.empty(count, dtype=np.int64)
    result[order] = place
    return result, order[np.array(centers, dtype=np.int64)]
