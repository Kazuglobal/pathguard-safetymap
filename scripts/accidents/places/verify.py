"""作ったデータ(public/data/accidents)を、本票の CSV から数え直して確かめる。

  python -m scripts.accidents.places.verify --csv 2019=<honhyo_2019.csv> … --csv 2025=<honhyo_2025.csv>

集計のコード(load・grouping・build)は使わず、CSV の読み方も距離の計算(pyproj の測地線)も別に書いている。確かめること:
  1. 市区町村ごとの件数(全体・歩行者・自転車・死亡事故)が、CSV と同じ
  2. どの場所も、円の中で実際に起きた件数より多く数えていない
  3. まわり60mにほかの場所がない場所は、件数も、内訳(年・時刻・歩行者・自転車・死亡・土日祝・交差点・信号・雨・暗さ)も、CSV とぴったり同じ
  4. 全国の場所の件数を足すと、「まとめた事故」の件数になる(1件を二重に数えていない)
  5. 全国・都道府県・政令指定都市のファイルから出す上位30が、すべての場所から出す上位30と、画面のどの条件でも同じ
  6. 道路の死亡事故は、すべてどこかの場所に入っている
  7. 1件だけの場所のファイル(singles)の事故は、どれも CSV の1件と位置・内訳がぴったり同じ。場所の件数と合わせると、道路の事故の全件になる
  8. 場所の中心と1件だけの場所は、どの2つも30mより離れている(まとめ残しがない)。位置は約1mに丸めてあるので、28m未満の組がないことを見る
  9. 「この地点のまわり」で読む町を決める範囲(areas.json)に、その町のファイルの事故がすべて入っている
"""
import argparse
import csv
import json
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from pyproj import Geod
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / 'public/data/accidents'
LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
RADIUS = 30.0
ROUNDING = 1.0  # 中心の位置は 0.00001 度(約1m)に丸めてあるので、円のふちの前後1mはどちらともいえない
COLUMNS = ('都道府県コード', '市区町村コード', '路線コード', '事故内容', '発生日時　　年', '発生日時　　時',
           '当事者種別（当事者A）', '当事者種別（当事者B）', '地点　緯度（北緯）', '地点　経度（東経）', '曜日(発生年月日)', '祝日(発生年月日)',
           '道路形状', '信号機', '天候', '昼夜')
AT_INTERSECTION = {1, 31, 7, 37}  # 交差点と、交差点付近(コード表の「道路形状」)


def dms(value: str) -> float:
    """「430607590」= 43度06分07.590秒"""
    digits = value.strip().rjust(10, '0')
    return int(digits[:-7]) + int(digits[-7:-5]) / 60 + int(digits[-5:]) / 1000 / 3600


def read(job: tuple[str, str]) -> np.ndarray:
    year, path = job
    prefectures = json.loads((ROOT / f'scripts/accidents/definitions/{year}.json').read_text(encoding='utf-8'))['prefectureMap']
    rows = []
    with open(path, encoding='cp932', newline='') as source:
        reader = csv.reader(source)
        header = [name.strip() for name in next(reader)]
        at = [header.index(name) for name in COLUMNS]
        for row in reader:
            prefecture, town, route, outcome, occurred, hour, a, b, latitude, longitude, weekday, holiday, shape, signal, weather, light = (row[index].strip() for index in at)
            if not 2019 <= int(occurred) <= 2025:
                continue
            parties = {a.zfill(2), b.zfill(2)}
            rows.append((int(prefectures[prefecture] + town.zfill(3)), 4000 <= int(route) // 10 <= 5999, int(occurred), int(hour),
                         '61' in parties, bool(parties & {'51', '52'}), outcome == '1', dms(latitude), dms(longitude), weekday in ('1', '7') or holiday == '1',
                         int(shape) in AT_INTERSECTION, int(signal) != 7, int(weather) == 3, light.startswith('2')))
    return np.array(rows, dtype=np.float64)


def decode(text: str) -> list[tuple]:
    """(年, 時, 歩行者, 自転車, 死亡, 土日祝, 交差点, 信号, 雨, 暗い)"""
    result = []
    for start in range(0, len(text), 4):
        bits = 0
        for letter in text[start:start + 4]:
            bits = bits * 64 + LETTERS.index(letter)
        result.append((2019 + (bits >> 18), bits >> 13 & 31, bool(bits >> 12 & 1), bool(bits >> 11 & 1), bool(bits >> 10 & 1), bool(bits & 1),
                       bool(bits >> 3 & 1), bool(bits >> 4 & 1), (bits >> 5 & 3) == 1, bool(bits >> 7 & 1)))
    return result


def read_singles() -> dict[str, np.ndarray]:
    """町ごとの [緯度, 経度, 年, 時, 歩行者, 自転車, 死亡, 土日祝, 交差点, 信号, 雨, 暗い](緯度・経度は × 10^5)"""
    value = np.zeros(128, dtype=np.int64)
    value[[ord(letter) for letter in LETTERS]] = np.arange(64)
    result = {}
    for path in sorted((DATA / 'singles').glob('*.json')):
        file = json.loads(path.read_text(encoding='utf-8'))
        digits = value[np.frombuffer(file['spots'].encode('ascii'), dtype=np.uint8)].reshape(-1, 10)
        number = lambda *columns: sum(digits[:, column] * 64 ** power for power, column in enumerate(reversed(columns)))
        bits = number(6, 7, 8, 9)
        result[path.stem] = np.column_stack([file['south'] + number(0, 1, 2), file['west'] + number(3, 4, 5), 2019 + (bits >> 18), bits >> 13 & 31, *(bits >> shift & 1 for shift in (12, 11, 10, 0, 3, 4)), (bits >> 5 & 3) == 1, bits >> 7 & 1])
    return result


def check_singles(files: dict[str, dict], keys: np.ndarray, repeated: int, table: np.ndarray, problems: list[str]) -> None:
    singles = read_singles()
    if set(singles) != set(files):
        problems.append('町のファイルと、1件だけの場所のファイルの数が違う')
    rows = np.concatenate(list(singles.values()))
    if len(rows) + repeated != len(table):
        problems.append(f'場所の事故 {repeated} 件 + 1件だけの場所 {len(rows)} 件が、道路の事故 {len(table)} 件と違う')

    # 1件 = 1つの大きな数(緯度23・経度24・年3・時5・はい/いいえ8 = 63ビット)にして、CSV にある数より多くないかを見る
    _, _, year, hour, walk, bike, fatal, latitude, longitude, day_off, *others = table.T

    def pack(lat: np.ndarray, lon: np.ndarray, occurred: np.ndarray, at_hour: np.ndarray, *flags: np.ndarray) -> np.ndarray:
        packed = ((lat << 24 | lon) << 3 | occurred - 2019) << 5 | at_hour
        for flag in flags:
            packed = packed << 1 | flag
        return packed

    integers = lambda *columns: [np.round(column).astype(np.int64) for column in columns]
    known, times = np.unique(pack(*integers(latitude * 1e5, longitude * 1e5, year, hour, walk, bike, fatal, day_off, *others)), return_counts=True)
    ours, used = np.unique(pack(*rows.T), return_counts=True)
    at = np.minimum(np.searchsorted(known, ours), len(known) - 1)
    missing = int(used[known[at] != ours].sum()) + int((used > times[at])[known[at] == ours].sum())
    if missing:
        problems.append(f'1件だけの場所のうち {missing} 件が CSV にない')
    print(f'7. 1件だけの場所 {len(rows):,} 件が CSV とぴったり同じ。場所の事故 {repeated:,} 件と合わせて {len(rows) + repeated:,} 件(道路の事故の全件 {len(table):,} 件)', flush=True)

    points, geod, close = np.concatenate([keys, rows[:, :2]]) / 1e5, Geod(ellps='GRS80'), 0
    limit = RADIUS - 2 * ROUNDING  # 2つの点のどちらも、約1mの幅で丸めてある
    for band in np.unique(np.round(points[:, 0])):
        near = points[np.abs(points[:, 0] - band) < 0.502]
        pairs = cKDTree(np.column_stack([near[:, 0] * 111_000, near[:, 1] * 111_000 * np.cos(np.radians(band))])).query_pairs(limit * 1.03, output_type='ndarray')
        if len(pairs):
            a, b = near[pairs[:, 0]], near[pairs[:, 1]]
            close += int((geod.inv(a[:, 1], a[:, 0], b[:, 1], b[:, 0])[2] < limit).sum())
    if close:
        problems.append(f'30mより近いのに、別の場所になっている組が {close} 組ある')
    print(f'8. 場所の中心と1件だけの場所 {len(points):,} か所に、{limit:.0f}m より近い組はない(30mから、位置の丸めの分を引いて見た)', flush=True)

    outside = 0
    for code, _, _, _, bounds in json.loads((DATA / 'areas.json').read_text(encoding='utf-8'))['towns']:
        inside = np.concatenate([np.array([row[:2] for row in files[code]['places']], dtype=np.int64).reshape(-1, 2), singles[code][:, :2]])
        if len(inside):
            south, west, north, east = np.array(bounds or [0, 0, 0, 0]) * 100
            outside += int(((inside[:, 0] < south) | (inside[:, 0] > north) | (inside[:, 1] < west) | (inside[:, 1] > east)).sum())
    if outside:
        problems.append(f'町の範囲(areas.json)の外にある事故・場所が {outside} ある')
    print(f'9. {len(singles):,} の市区町村の範囲に、ファイルの事故がすべて入っている', flush=True)


def screen_top(rows: list[list], scope: str, singles: bool, matches, top: int) -> list[tuple[int, int, int]]:
    """画面(lib/accidents/places.ts の rankPlaces)と同じ順で、上位の [緯度, 経度, 件数] を出す"""
    ranked = []
    for order, row in enumerate(rows):
        if (len(row[-1]) < 2 and not singles) or (scope != 'all' and (row[2] == 1) != (scope == 'intersection')):
            continue
        count = sum(1 for record in row[-1] if matches(record))
        if count:
            ranked.append((-count, -len(row[-1]), order, row[0], row[1]))
    return [(latitude, longitude, -count) for count, _, _, latitude, longitude in sorted(ranked)[:top]]


def check_regions(files: dict[str, dict], problems: list[str]) -> int:
    meta = json.loads((ROOT / 'lib/data/accident-places.json').read_text(encoding='utf-8'))
    # 町のファイルにある場所を、重なりを除いて、作ったときと同じ順(件数・緯度・経度)に並べる
    every = {}
    for file in files.values():
        for row in file['places']:
            every.setdefault((row[0], row[1]), ([*row[:3], decode(row[9])], file['areas'][row[4]][0]))
    ordered = sorted(every.values(), key=lambda item: (-len(item[0][-1]), item[0][0], item[0][1]))
    rows, wards = [row for row, _ in ordered], [ward for _, ward in ordered]
    people = {'all': lambda r: True, 'walk': lambda r: r[2], 'bike': lambda r: r[3]}
    times = {'all': range(24), 'go': (7, 8), 'back': (14, 15, 16), 'evening': (17, 18), 'night': (19, 20, 21, 22, 23, 0, 1, 2, 3, 4)}
    names = {file['code']: file['name'] for file in files.values()}
    checked = 0
    # 180通りを全部の範囲で確かめると長いので、範囲ごとに30通りずつ、ずらして当てる(どの条件も、10以上の範囲で確かめる)
    combos = [(who, when, recent, fatal, scope) for who in people for when in times for recent in (False, True) for fatal in (False, True) for scope in ('all', 'intersection', 'road')]
    regions = sorted((DATA / 'regions').glob('*.json'))
    for number, path in enumerate(regions):
        region = json.loads(path.read_text(encoding='utf-8'))
        code = region['code']
        if code == 'jp':
            inside = lambda ward: True
        elif len(code) == 2:
            inside = lambda ward, code=code: ward.startswith(code)
        else:
            inside = lambda ward, code=code, city=region['name']: ward[:2] == code[:2] and names[ward].startswith(city)
        chosen = [index for index, ward in enumerate(wards) if inside(ward)]
        own_rows = [rows[index] for index in chosen]
        listed = [[*row[:3], decode(row[9])] for row in region['places']]
        # 全国は場所が多いので、件数の多い組み合わせだけを確かめる
        for who, when, recent, fatal, scope in (combos[::12] if code == 'jp' else combos[number % 6::6]):
            hours = set(times[when])
            weekday = when in ('go', 'back')
            matches = lambda r, who=people[who], recent=recent, fatal=fatal: who(r) and r[1] in hours and not (weekday and r[5]) and (not recent or r[0] >= meta['recentFrom']) and (not fatal or r[4])
            expected = screen_top(own_rows, scope, fatal, matches, meta['regionTop'])
            actual = screen_top(listed, scope, fatal, matches, meta['regionTop'])
            checked += 1
            if expected != actual:
                problems.append(f'{region["name"]} の上位: {who}/{when}/{"最近" if recent else "全期間"}/{"死亡" if fatal else "すべて"}/{scope} が全場所から数えた結果と違う')
    return checked


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--csv', action='append', required=True, metavar='YEAR=PATH')
    with ProcessPoolExecutor(3) as pool:
        table = np.concatenate(list(pool.map(read, [tuple(item.split('=', 1)) for item in parser.parse_args().csv])))
    area, highway, year, hour, walk, bike, fatal, latitude, longitude, day_off, *others = table.T
    located = (latitude > 20) & (latitude < 46) & (longitude > 122) & (longitude < 154)
    print(f'CSV の期間内の事故 {len(table):,} 件', flush=True)

    problems: list[str] = []
    files = {path.stem: json.loads(path.read_text(encoding='utf-8')) for path in sorted((DATA / 'towns').glob('*.json'))}

    # 1. 市区町村ごとの件数。浜松市は区の再編をまたぐので、3区の合計で比べる
    hamamatsu = lambda code: 22130 if 22131 <= code <= 22140 else 40231 if code == 40305 else code
    from_csv = {name: Counter() for name in ('total', 'walk', 'bike', 'fatal')}
    towns = np.array([hamamatsu(int(code)) for code in area])
    for name, flag in (('total', np.ones(len(table), bool)), ('walk', walk == 1), ('bike', bike == 1), ('fatal', fatal == 1)):
        from_csv[name].update(towns[flag].tolist())
        ours = Counter()
        for code, file in files.items():
            ours[hamamatsu(int(code))] += file[name]
        for code in {*from_csv[name], *ours} - {47995, 47996}:
            if from_csv[name][code] != ours[code]:
                problems.append(f'{code} の {name}: CSV {from_csv[name][code]} / データ {ours[code]}')
    print(f'1. 市区町村ごとの件数: {len(files):,} の市区町村で4つの件数を比べた', flush=True)

    # 2〜4. 場所ごとの件数
    places = {(row[0], row[1]): (row[9], bool(file.get('few'))) for file in files.values() for row in file['places']}
    keys = np.array(list(places), dtype=np.int64)
    texts = [text for text, _ in places.values()]
    counts = np.array([len(text) // 4 for text in texts])
    centers = keys / 1e5
    street = np.flatnonzero(located & (highway == 0))
    # 緯度・経度をおおまかな m にして近くの候補を選び、本当の距離は測地線で測る
    flat = lambda lat, lon: np.column_stack([lat * 111_000, lon * 111_000 * np.cos(np.radians(np.round(lat)))])
    geod = Geod(ellps='GRS80')
    edge = Counter()
    exact = compared = 0
    accident_tree = {}
    for band in np.unique(np.round(centers[:, 0])):
        chosen = np.flatnonzero(np.round(centers[:, 0]) == band)
        near = street[np.abs(latitude[street] - band) < 0.502]
        project = lambda lat, lon: np.column_stack([lat * 111_000, lon * 111_000 * np.cos(np.radians(band))])
        tree = cKDTree(project(latitude[near], longitude[near]))
        all_centers = np.flatnonzero(np.abs(centers[:, 0] - band) < 0.502)
        center_tree = cKDTree(project(centers[all_centers, 0], centers[all_centers, 1]))
        around = project(centers[chosen, 0], centers[chosen, 1])
        lonely = np.array([len(found) == 1 for found in center_tree.query_ball_point(around, 2 * (RADIUS + ROUNDING) * 1.03)])
        candidates = tree.query_ball_point(around, RADIUS * 1.1)
        sizes = np.array([len(found) for found in candidates])
        members = near[np.concatenate([np.array(found, dtype=np.int64) for found in candidates])]
        owner = np.repeat(np.arange(len(chosen)), sizes)
        _, _, distance = geod.inv(centers[chosen, 1][owner], centers[chosen, 0][owner], longitude[members], latitude[members])
        surely, maybe = distance <= RADIUS - ROUNDING, distance <= RADIUS + ROUNDING
        low, high = np.bincount(owner[surely], minlength=len(chosen)), np.bincount(owner[maybe], minlength=len(chosen))
        for index in np.flatnonzero(counts[chosen] > high):
            problems.append(f'{keys[chosen[index]].tolist()}: 円の中に {high[index]} 件しかないのに {counts[chosen[index]]} 件')
        order = np.argsort(owner, kind='stable')
        starts = np.searchsorted(owner[order], np.arange(len(chosen) + 1))
        for index in np.flatnonzero(lonely):
            compared += 1
            if low[index] != high[index]:  # ちょうど円のふちに事故がある。中心の丸めで変わるので、幅の中にあることだけを見る
                edge['ふち'] += 1
                if not low[index] <= counts[chosen[index]] <= high[index]:
                    problems.append(f'{keys[chosen[index]].tolist()}: CSV {low[index]}〜{high[index]} 件 / データ {counts[chosen[index]]} 件')
                continue
            inside = members[order[starts[index]:starts[index + 1]]]
            inside = inside[distance[order[starts[index]:starts[index + 1]]] <= RADIUS]
            expected = sorted(zip(year[inside].astype(int).tolist(), hour[inside].astype(int).tolist(), (walk[inside] == 1).tolist(), (bike[inside] == 1).tolist(), (fatal[inside] == 1).tolist(), (day_off[inside] == 1).tolist(),
                                  *((column[inside] == 1).tolist() for column in others)))
            if expected != sorted(decode(texts[chosen[index]])):
                problems.append(f'{keys[chosen[index]].tolist()}: 内訳が CSV と違う')
            else:
                exact += 1
    print(f'2. 円の中の件数より多い場所がないこと: {len(keys):,} か所\n3. ほかの場所と離れている {compared:,} か所のうち、内訳までぴったり同じ {exact:,} か所(円のふちに事故がある {edge["ふち"]:,} か所は、幅の中にあることを確認)', flush=True)

    meta = json.loads((ROOT / 'lib/data/accident-places.json').read_text(encoding='utf-8'))
    several = counts >= 2
    if (int(several.sum()), int(counts[several].sum())) != (meta['places'], meta['grouped']):
        problems.append(f'2件以上の場所: {int(several.sum())} か所 {int(counts[several].sum())} 件 / 記録 {meta["places"]} か所 {meta["grouped"]} 件')
    if int(counts.sum()) > len(street):
        problems.append('場所の件数の合計が、道路の事故の件数より多い')
    print(f'4. 2件以上の場所の合計 {int(counts[several].sum()):,} 件 (道路の事故 {len(street):,} 件の {counts[several].sum() / len(street):.1%})')

    deaths, listed = int(fatal[street].sum()), sum(record[4] for text in texts for record in decode(text))
    if deaths != listed:
        problems.append(f'道路の死亡事故 {deaths} 件のうち、場所に入っているのは {listed} 件')
    print(f'6. 道路の死亡事故 {deaths:,} 件がすべて場所に入っている', flush=True)
    check_singles(files, keys, int(counts.sum()), table[street], problems)

    checked = check_regions(files, problems)
    print(f'5. 全国・都道府県・政令指定都市の上位: {checked:,} 通りの範囲と条件で比べた', flush=True)

    print(f'\n合わないもの: {len(problems)} 件')
    for problem in problems[:30]:
        print(' -', problem)
    raise SystemExit(1 if problems else 0)


if __name__ == '__main__':
    main()
