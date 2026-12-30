"""「町の交通事故が多い場所」(/accidents)のデータを作る。

  python -m scripts.accidents.places.build --csv-dir <honhyo_YYYY.csv のフォルダ> --towns <国勢調査の境界> --junctions <交差点名> --kana <団体コード表.xlsx>

出すもの(すべて公開データ。元の事故の番号・日付・細かい時刻は出さない):
  public/data/accidents/areas.json             都道府県・市区町村の一覧(読みがな・件数)
  public/data/accidents/towns/<市区町村>.json  その町の「同じ場所(半径30m)で2件以上」の場所ぜんぶ。1件だけの場所は、少ない町と死亡事故だけ
  public/data/accidents/singles/<市区町村>.json  towns に入れなかった、1件だけの場所の事故。まわりの事故をもれなく出す「事故の再生」(/accidents/replay)で、towns と合わせて読む
  public/data/accidents/regions/<範囲>.json    全国・都道府県・政令指定都市で、条件ごとの上位に入る場所
  lib/data/accident-places.json                期間・件数・出典(画面の「データについて」)
"""
import argparse
import json
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

from .grouping import MINIMUM, RADIUS_METERS, group_places, to_metric
from .junctions import load_junctions, match_junctions
from .load import FIRST_YEAR, INTERSECTION_SHAPES, LAST_YEAR, ROOT, Accidents, in_japan, is_expressway, load
from .towns import HAMAMATSU_NORTH, HAMAMATSU_OLD, current_area, match_towns

OUTPUT = ROOT / 'public/data/accidents'
RENUMBERED = {40305: 40231}      # 福岡県 那珂川町 → 那珂川市(2018年10月)
UNDEFINED = {47995, 47996}       # 警察庁のコード表に説明がない番号。県の件数にだけ入れる
WITHOUT_RECORDS = set(range(1695, 1701))  # 北方領土の6村。警察庁の記録の対象ではないので、0件とも書かない

KIND_ROAD, KIND_INTERSECTION, KIND_CROSSING, KIND_OPEN, KIND_BRIDGE, KIND_TUNNEL = range(6)
ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

# 画面の条件(lib/accidents/places.ts と同じ)。全国・都道府県の一覧は、この組み合わせすべての上位を入れる。登校(go)と下校(back)は平日だけ
TIMES = {'all': range(24), 'go': range(7, 9), 'back': range(14, 17), 'evening': range(17, 19), 'night': (*range(19, 24), *range(0, 5))}
WEEKDAY_ONLY = {'go', 'back'}
RECENT_FROM = LAST_YEAR - 2
REGION_TOP = 30
FEW_PLACES = 10  # 2件以上の場所がこれより少ない町では、1件だけの場所も出す(何も出ない町をなくす)
OFFSET_LIMIT = 64 ** 3  # singles の位置は、町の南西の角からの差(度 × 10^5)を3文字で書く。約2.6度まで


def record_bits(a: Accidents) -> np.ndarray:
    """1件の事故を24ビットにする(lib/accidents/places.ts の decodeRecords と同じ並び)"""
    kind = np.select([a.accident_type == 1, a.accident_type == 21, a.accident_type == 41], [0, 1, 2], 3)
    weather = np.select([a.weather == 3, a.weather == 5, a.weather == 4], [1, 2, 3], 0)
    bits = a.year - FIRST_YEAR
    for value, width in ((a.hour, 5), (a.pedestrian, 1), (a.bicycle, 1), (a.fatal, 1), (kind, 2), (a.dark, 1), (weather, 2),
                         (a.signal, 1), (np.isin(a.shape, INTERSECTION_SHAPES), 1), (a.young, 1), (a.elderly, 1), (a.day_off, 1)):
        bits = (bits << width) | value.astype(np.int64)
    return bits


def encode(bits: np.ndarray) -> str:
    return ''.join(ALPHABET[value >> shift & 63] for value in np.sort(bits).tolist() for shift in (18, 12, 6, 0))


def singles_file(code: int, latitude: np.ndarray, longitude: np.ndarray, bits: np.ndarray) -> dict:
    """1件だけの場所を、1件 = 10文字(南からの差3・西からの差3・事故の条件4)でならべる(lib/accidents/places.ts の parseSinglesFile と同じ並び)"""
    south, west = (int(values.min()) if len(values) else 0 for values in (latitude, longitude))
    order = np.lexsort((bits, longitude, latitude))
    rows = np.column_stack([latitude - south, longitude - west, bits])[order]
    if len(rows) and rows[:, :2].max() >= OFFSET_LIMIT:
        raise ValueError(f'{code}: 事故の位置が広がりすぎていて、3文字で書けません')
    letters = lambda value, count: ''.join(ALPHABET[value >> 6 * at & 63] for at in range(count - 1, -1, -1))
    return {'code': f'{code:05d}', 'south': south, 'west': west, 'spots': ''.join(letters(a, 3) + letters(b, 3) + letters(c, 4) for a, b, c in rows.tolist())}


def majority(place: np.ndarray, count: int, flag: np.ndarray, size: np.ndarray) -> np.ndarray:
    return np.bincount(place, flag, count) * 2 > size


def place_kinds(a: Accidents, place: np.ndarray, size: np.ndarray) -> np.ndarray:
    """警察庁の「道路形状」で、その場所の事故の半分より多くを占めるもの"""
    most = lambda *shapes: majority(place, len(size), np.isin(a.shape, shapes), size)
    return np.select([most(*INTERSECTION_SHAPES), most(21, 22, 23), most(0), most(12), most(11)],
                     [KIND_INTERSECTION, KIND_CROSSING, KIND_OPEN, KIND_BRIDGE, KIND_TUNNEL], KIND_ROAD)


def national_routes(a: Accidents, place: np.ndarray, size: np.ndarray) -> np.ndarray:
    """事故の半分より多くが同じ国道なら、その番号 × 10 + バイパスなら 1。都道府県道の番号は、本票では実際の番号と違うので使わない"""
    line = a.route // 10
    national = (line >= 1) & (line < 1000)
    keys, counts = np.unique(np.column_stack([place[national], line[national]]), axis=0, return_counts=True)
    result = np.zeros(len(size), dtype=np.int64)
    chosen = counts * 2 > size[keys[:, 0]]
    result[keys[chosen, 0]] = keys[chosen, 1] * 10
    bypass = majority(place, len(size), national & (a.route % 10 > 0), size)
    return result + (bypass & (result > 0))


def read_codes(path: Path) -> dict[int, tuple[str, str, str, str]]:
    """総務省の団体コード表: 番号 → (都道府県, 市区町村, 都道府県のよみ, 市区町村のよみ)"""
    space = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
    archive = zipfile.ZipFile(path)
    # ふりがな(rPh)は読まない
    text = [''.join(t.text or '' for part in (item, *item.findall(f'{space}r')) for t in part.findall(f'{space}t')) for item in ET.fromstring(archive.read('xl/sharedStrings.xml')).findall(f'{space}si')]
    hiragana = lambda value: ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in unicodedata.normalize('NFKC', value))
    result = {}
    for sheet in ('sheet1', 'sheet2'):
        for row in ET.fromstring(archive.read(f'xl/worksheets/{sheet}.xml')).iter(f'{space}row'):
            cells = {}
            for cell in row.findall(f'{space}c'):
                value = cell.find(f'{space}v')
                if value is not None:
                    cells[cell.get('r').rstrip('0123456789')] = text[int(value.text)] if cell.get('t') == 's' else value.text
            code = str(cells.get('A', ''))
            if code.isdigit() and len(code) == 6 and cells.get('C'):
                result[int(code[:5])] = (cells['B'].strip(), cells['C'].strip(), hiragana(cells['D'].strip()), hiragana(cells['E'].strip()))
    return result


def region_members(kept: dict[str, np.ndarray], kinds: np.ndarray, size: np.ndarray, tie: np.ndarray, regions: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    """全国・都道府県・市ごとに、どの条件でも上位 REGION_TOP に入る場所をすべて集める。1件だけの場所は「死亡事故だけ」のときに出す"""
    chosen = {name: set() for name in regions}
    count = len(size)
    people = {'all': np.ones(len(kept['place']), bool), 'walk': kept['pedestrian'], 'bike': kept['bicycle']}
    for who in people.values():
        for slot, hours in TIMES.items():
            in_time = np.isin(kept['hour'], tuple(hours)) & (~kept['day_off'] if slot in WEEKDAY_ONLY else True)
            for recent in (False, True):
                in_years = kept['year'] >= RECENT_FROM if recent else True
                for fatal in (False, True):
                    flag = who & in_time & in_years & (kept['fatal'] if fatal else True)
                    total = np.bincount(kept['place'][flag], minlength=count)
                    ranking = np.lexsort((tie, -size, -total))
                    ranking = ranking[(total[ranking] > 0) & (fatal | (size[ranking] >= MINIMUM))]
                    for kind in (None, True, False):
                        order = ranking if kind is None else ranking[(kinds[ranking] == KIND_INTERSECTION) == kind]
                        for name, inside in regions.items():
                            chosen[name].update(order[inside[order]][:REGION_TOP].tolist())
    return {name: np.array(sorted(members), dtype=np.int64) for name, members in chosen.items()}


def write(path: Path, value: object) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n'
    path.write_text(text, encoding='utf-8', newline='\n')
    return len(text.encode('utf-8'))


def quiet_towns(place: np.ndarray, police: np.ndarray, towns: dict[int, str]) -> set[int]:
    """2件以上の場所が FEW_PLACES より少ない市区町村"""
    pairs = np.unique(np.column_stack([police[place >= 0], place[place >= 0]]), axis=0)
    counts = dict(zip(*(values.tolist() for values in np.unique(pairs[:, 0], return_counts=True))))
    return {code for code in towns if counts.get(code, 0) < FEW_PLACES}


def tidy_area(codes: np.ndarray) -> np.ndarray:
    result = codes.copy()
    for old, new in RENUMBERED.items():
        result[codes == old] = new
    return result


def current_areas(a: Accidents, towns: Path) -> np.ndarray:
    """本票の市区町村の番号を、いまの番号にする。浜松市の旧北区だけは、位置の町名で新しい区に分ける"""
    result = tidy_area(a.area)
    for code in HAMAMATSU_OLD:
        if code != HAMAMATSU_NORTH:
            result[result == code] = current_area(code, '')
    north = np.flatnonzero(result == HAMAMATSU_NORTH)
    if len(north):
        found = match_towns(towns, a.latitude[north], a.longitude[north], RADIUS_METERS).area
        result[north] = np.where(np.isin(found, (22138, 22139)), found, 22139)
    return result


class PlaceTable:
    """場所1つぶんの情報を、ファイルごとの表(名前は番号で引く)にして書き出す"""

    def __init__(self, **columns):
        self.__dict__.update(columns)

    def file(self, places: np.ndarray, names: dict[int, str], home: int | None) -> dict:
        towns, junctions, areas = {}, {}, {}
        index = lambda table, value: table.setdefault(value, len(table))
        if home is not None:
            index(areas, home)
        rows = []
        for p in places.tolist():
            own, hint = int(self.own[p]), int(self.hint[p])
            near = sorted(code for code in self.touching[p] if code != self.area[p] and code in names)
            rows.append([
                int(self.latitude[p]), int(self.longitude[p]), int(self.kind[p]), int(self.route[p]), index(areas, int(self.area[p])),
                index(towns, self.town[p]) if self.town[p] else -1, index(junctions, self.names[own]) if own >= 0 else -1,
                [index(junctions, self.names[hint]), int(self.direction[p]), int(self.meters[p])] if hint >= 0 else 0,
                [index(areas, code) for code in near], self.codes[p],
            ])
        return {'areas': [[f'{code:05d}', names[code]] for code in areas], 'towns': list(towns), 'junctions': list(junctions), 'places': rows}


def main() -> None:
    parser = argparse.ArgumentParser(description='「町の交通事故が多い場所」のデータを作る')
    parser.add_argument('--csv', action='append', required=True, metavar='YEAR=PATH')
    parser.add_argument('--towns', type=Path, required=True)
    parser.add_argument('--junctions', type=Path, required=True)
    parser.add_argument('--kana', type=Path, required=True)
    options = parser.parse_args()

    accidents = load({int(year): path for year, path in (item.split('=', 1) for item in options.csv)})
    located, highway = in_japan(accidents.latitude, accidents.longitude), is_expressway(accidents.route)
    codes = read_codes(options.kana)
    wards_of = lambda code: [key for key, (prefecture, name, _, _) in codes.items() if prefecture == codes[code][0] and name.startswith(codes[code][1]) and name.endswith('区') and key != code]
    children = {code: wards for code in sorted(codes) if codes[code][1].endswith('市') and (wards := sorted(wards_of(code)))}
    names = {code: value[1] for code, value in codes.items() if code not in WITHOUT_RECORDS}
    towns = {code: name for code, name in names.items() if code not in children}
    police = current_areas(accidents, options.towns)

    on_street = np.flatnonzero(located & ~highway)
    street, street_police = accidents.take(on_street), police[on_street]
    place, centers = group_places(street.latitude, street.longitude)
    grouped, repeated = int((place >= 0).sum()), len(centers)
    quiet = quiet_towns(place, street_police, towns)
    # 1件だけの場所: 少ない町ではすべて。ほかの町では死亡事故だけ(「死亡事故だけ」を選んだときに、もれなく出す)
    alone = np.flatnonzero((place < 0) & (np.isin(street_police, sorted(quiet)) | street.fatal))
    place[alone] = repeated + np.arange(len(alone))
    centers = np.concatenate([centers, alone])
    latitude = np.round(street.latitude[centers] * 1e5).astype(np.int64)
    longitude = np.round(street.longitude[centers] * 1e5).astype(np.int64)
    size = np.bincount(place[place >= 0], minlength=len(centers))
    # 件数の多い順。同じ件数は位置の順にそろえる
    order = np.lexsort((longitude, latitude, -size))
    latitude, longitude, size = latitude[order], longitude[order], size[order]
    renumber = np.empty(len(order), dtype=np.int64)
    renumber[order] = np.arange(len(order))
    inside = np.flatnonzero(place >= 0)
    members, at = street.take(inside), renumber[place[inside]]
    print(f'まとめ: {repeated:,} か所 / {grouped:,} 件 (道路の事故 {len(street):,} 件)。少ない町 {len(quiet)}。1件だけの場所(少ない町と死亡事故) {len(alone):,}', flush=True)

    kind, route = place_kinds(members, at, size), national_routes(members, at, size)
    match = match_towns(options.towns, latitude / 1e5, longitude / 1e5, RADIUS_METERS)
    junctions, stamp = load_junctions(options.junctions)
    named = match_junctions(junctions, latitude / 1e5, longitude / 1e5, kind == KIND_INTERSECTION, kind == KIND_CROSSING, RADIUS_METERS)
    print(f'町名 {sum(map(bool, match.town)):,} / 交差点名 {int((named.own >= 0).sum()):,} / 目じるし {int((named.hint >= 0).sum()):,}', flush=True)

    # 場所の市区町村は中心の位置で決める。町の形の外(橋・埋立地)では、本票でいちばん多い番号
    member_police = street_police[inside]
    area = match.area.copy()
    for p in np.flatnonzero(area == 0).tolist():
        values, counts = np.unique(member_police[at == p], return_counts=True)
        area[p] = next((value for value in values[np.argsort(-counts, kind='stable')] if int(value) in towns), min(match.touching[p], default=0))
        match.touching[p].add(int(area[p]))
    unknown = sorted({int(code) for code in np.unique(area) if int(code) not in towns} | {int(code) for code in np.unique(police) if int(code) not in towns} - UNDEFINED)
    if unknown:
        raise ValueError(f'市区町村の一覧にない番号です: {unknown}')

    bits = record_bits(members)
    by_place = np.argsort(at, kind='stable')
    edges = np.concatenate([[0], np.cumsum(size)])
    table = PlaceTable(
        latitude=latitude, longitude=longitude, kind=kind, route=route, area=area, town=match.town, touching=match.touching, names=junctions.names,
        own=named.own, hint=named.hint, direction=named.hint_direction, meters=named.hint_meters,
        codes=[encode(bits[by_place[a:b]]) for a, b in zip(edges, edges[1:])],
    )

    listed = defaultdict(list)
    for p, touched in enumerate(match.touching):
        for code in touched | {int(area[p])}:
            listed[code].append(p)

    # 残りの、1件だけの場所。画面に町の名前は出さないので、いちばん近い場所と同じ町のファイルに入れる(町の範囲が広がりすぎない)
    rest = np.flatnonzero(place < 0)
    _, nearest = cKDTree(to_metric(latitude / 1e5, longitude / 1e5)).query(to_metric(street.latitude[rest], street.longitude[rest]))
    rest_area = area[nearest]
    rest_latitude, rest_longitude = (np.round(values[rest] * 1e5).astype(np.int64) for values in (street.latitude, street.longitude))
    rest_bits = record_bits(street.take(rest))
    rest_of = {code: np.flatnonzero(rest_area == code) for code in sorted(towns)}
    print(f'towns に入れない1件だけの場所 {len(rest):,}', flush=True)

    def summary(flag: np.ndarray) -> dict:
        return {
            'total': int(flag.sum()), 'walk': int((flag & accidents.pedestrian).sum()), 'bike': int((flag & accidents.bicycle).sum()),
            'fatal': int((flag & accidents.fatal).sum()), 'highway': int((flag & highway).sum()), 'unknown': int((flag & ~located).sum()),
        }

    sizes = {}
    for code in sorted(towns):
        places = np.array(listed.get(code, []), dtype=np.int64)
        sizes[code] = write(OUTPUT / f'towns/{code:05d}.json', {'code': f'{code:05d}', 'name': towns[code], **({'few': 1} if code in quiet else {}), **summary(police == code), **table.file(places, names, code)})

    single_sizes = {code: write(OUTPUT / f'singles/{code:05d}.json', singles_file(code, rest_latitude[own], rest_longitude[own], rest_bits[own])) for code, own in rest_of.items()}

    regions = {'jp': np.ones(len(size), bool)}
    regions |= {f'{prefecture:02d}': area // 1000 == prefecture for prefecture in range(1, 48)}
    regions |= {f'{parent:05d}': np.isin(area, wards) for parent, wards in children.items()}
    kept = {'place': at, 'hour': members.hour, 'year': members.year, 'pedestrian': members.pedestrian, 'bicycle': members.bicycle, 'fatal': members.fatal, 'day_off': members.day_off}
    top = region_members(kept, kind, size, np.arange(len(size)), regions)
    prefecture_name = {code // 1000: value[0] for code, value in codes.items()}
    region_sizes = {}
    for name, chosen in top.items():
        if name == 'jp':
            title, flag = '全国', np.ones(len(accidents), bool)
        elif len(name) == 2:
            title, flag = prefecture_name[int(name)], accidents.area // 1000 == int(name)
        else:
            title, flag = names[int(name)], np.isin(police, children[int(name)])
        region_sizes[name] = write(OUTPUT / f'regions/{name}.json', {'code': name, 'name': title, 'spots': int((regions[name] & (size >= MINIMUM)).sum()), **summary(flag), **table.file(chosen, names, None)})

    def bounds(code: int) -> list[int] | int:
        # 場所のある範囲 [南, 西, 北, 東](度 × 1000)。「この地点のまわり」で、どの町のファイル(towns と singles)を読むかを決める
        places, own = np.array(listed.get(code, []), dtype=np.int64), rest_of[code]
        if len(places) + len(own) == 0:
            return 0
        lat, lon = np.concatenate([latitude[places], rest_latitude[own]]), np.concatenate([longitude[places], rest_longitude[own]])
        return [int(lat.min() // 100), int(lon.min() // 100), int(-(-lat.max() // 100)), int(-(-lon.max() // 100))]

    totals = {code: int(count) for code, count in zip(*np.unique(police, return_counts=True))}
    kana = {code // 1000: value[2] for code, value in codes.items()}
    area_bytes = write(OUTPUT / 'areas.json', {
        'prefectures': [[f'{prefecture:02d}', prefecture_name[prefecture], kana[prefecture], int((accidents.area // 1000 == prefecture).sum())] for prefecture in range(1, 48)],
        'cities': [[f'{parent:05d}', names[parent], codes[parent][3], sum(totals.get(code, 0) for code in children[parent])] for parent in children],
        'towns': [[f'{code:05d}', towns[code], codes[code][3], totals.get(code, 0), bounds(code)] for code in sorted(towns)],
    })
    write(ROOT / 'lib/data/accident-places.json', {
        'firstYear': FIRST_YEAR, 'lastYear': LAST_YEAR, 'recentFrom': RECENT_FROM, 'radiusMeters': int(RADIUS_METERS), 'minimum': MINIMUM, 'regionTop': REGION_TOP,
        'accidents': len(accidents), 'highway': int(highway.sum()), 'unknown': int((~located).sum()), 'grouped': grouped, 'places': repeated, 'fewPlaces': FEW_PLACES,
        'street': len(street),
        'junctionNamesAt': stamp[:10], 'cityCodes': [f'{parent:05d}' for parent in children],
    })
    print(json.dumps({'町': len(sizes), '町のファイル': sum(sizes.values()), '最大': max(sizes.items(), key=lambda item: item[1]),
                      '1件だけの場所のファイル': sum(single_sizes.values()), 'その最大': max(single_sizes.items(), key=lambda item: item[1]), '範囲': len(region_sizes), '範囲のファイル': sum(region_sizes.values()),
                      '範囲の最大': max(region_sizes.items(), key=lambda item: item[1]), '一覧': area_bytes}, ensure_ascii=False))


if __name__ == '__main__':
    main()
