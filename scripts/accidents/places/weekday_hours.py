"""警察庁の本票から平日・時間別の件数と市区町村の朝・午後の件数を再集計する。

python -m scripts.accidents.places.weekday_hours <honhyo_2019.csv 〜 honhyo_2025.csv を置いたディレクトリ>
全国の分布図と凡例の再作成: node scripts/accidents/places/render-figures.mjs
原本は https://www.npa.go.jp/publications/statistics/koutsuu/opendata/index_opendata.html
"""

import argparse
import csv
import json
from pathlib import Path

import numpy as np

from .load import FIRST_YEAR, LAST_YEAR, ROOT, Accidents, in_japan, is_expressway, load

SOURCE = 'https://www.npa.go.jp/publications/statistics/koutsuu/opendata/index_opendata.html'
SLOTS = ((7, 8), (14, 15, 16))  # lib/accidents/places.ts の morning / afternoon と一致させる


def weekday_rows(records: Accidents) -> np.ndarray:
    return in_japan(records.latitude, records.longitude) & ~is_expressway(records.route) & ~records.day_off


def aggregate(records: Accidents) -> tuple[np.ndarray, np.ndarray]:
    """都道府県（0は全国）×発生時と、市区町村×時間帯で、それぞれ全件・歩行者・自転車を数える。"""
    rows = weekday_rows(records)
    area = records.area[rows]
    region = area // 1000
    hour = records.hour[rows]
    if not (np.all((region >= 1) & (region <= 47)) and np.all((hour >= 0) & (hour < 24))):
        raise ValueError('都道府県または発生時が範囲外です')

    pedestrian, bicycle = records.pedestrian[rows], records.bicycle[rows]

    def counts(index: np.ndarray, included: np.ndarray, size: int) -> np.ndarray:
        return np.stack([np.bincount(index[mask], minlength=size)
                         for mask in (included, included & pedestrian, included & bicycle)], axis=-1)

    totals = counts(region * 24 + hour, np.ones(len(hour), dtype=bool), 48 * 24).reshape(48, 24, 3)
    totals[0] = totals[1:].sum(axis=0)
    towns = np.hstack([counts(area, np.isin(hour, slot), 48000) for slot in SLOTS])
    return totals, towns


def grid_counts(records: Accidents) -> np.ndarray:
    """北緯24度・東経122度から緯度1/20度、経度1/16度の区画で数える。南端と西端を含む。"""
    rows = weekday_rows(records) & np.isin(records.hour, np.concatenate(SLOTS))
    # 度分秒からの変換誤差で境界上の事故を隣の区画に入れない。本票の最小単位は0.001秒。
    y = np.floor(records.latitude[rows] * 20 + 1e-8).astype(int) - 24 * 20
    x = np.floor(records.longitude[rows] * 16 + 1e-8).astype(int) - 122 * 16
    shape = ((46 - 24) * 20, (146 - 122) * 16)
    cells = np.ravel_multi_index((y, x), shape)  # 範囲外があるときは欠落させずエラーで止める
    hour = records.hour[rows]
    return np.stack([np.bincount(cells[np.isin(hour, slot)], minlength=shape[0] * shape[1]).reshape(shape)
                     for slot in SLOTS], axis=-1)


def write_grid(grid: np.ndarray, totals: np.ndarray):
    if grid.sum(axis=(0, 1)).tolist() != [totals[0, list(slot), 0].sum() for slot in SLOTS]:
        raise ValueError('分布図と時間別の全国の件数が一致しません')
    output = ROOT / f'public/data/lp/weekday-grid-{FIRST_YEAR}-{LAST_YEAR}.csv'
    with output.open('w', encoding='utf-8-sig', newline='') as stream:
        writer = csv.writer(stream, lineterminator='\n')
        writer.writerow(['西端経度（東経・幅0.0625度）', '南端緯度（北緯・高さ0.05度）',
                         '平日7〜8時台の人身事故（件）', '平日14〜16時台の人身事故（件）',
                         '開始年', '終了年', '出典（警察庁 交通事故統計情報のオープンデータ）',
                         '集計・加工（土日祝・高速道路等・位置不明・計0件の区画を除く）'])
        for y, x in np.argwhere(grid.sum(axis=2) > 0):
            writer.writerow([122 + x / 16, 24 + y / 20, *grid[y, x], FIRST_YEAR, LAST_YEAR, SOURCE, 'PathGuardian'])


def town_report(totals: np.ndarray, towns: np.ndarray, index: dict) -> tuple[dict, list]:
    """全日の市区町村表と同じ地域で集計する。政令市を丸ごと選んだときの合計はCSVに重ねない。"""
    # scripts/lp/build-town-hours.py と同じ扱い。旧北区を二分できない浜松市は全市で合算。
    towns[40231] += towns[40305]  # 那珂川町 → 那珂川市
    towns[22130] += towns[22131:22141].sum(axis=0)
    unknown = towns[47995] + towns[47996]  # 沖縄県で市区町村を特定できない記録
    counts, rows = {}, []
    for code, name, *_ in index['prefectures']:
        region = json.loads((ROOT / f'public/data/lp/town-hours/{code}.json').read_text(encoding='utf-8'))
        selected = np.zeros(6, dtype=np.int64)
        for town, label, *_ in region['towns']:
            if not town.startswith(code) or town in counts:
                raise ValueError(f'市区町村表のコードを確認してください: {town}')
            values = towns[int(town)]
            selected += values
            counts[town] = values.tolist()
            rows.append((name, label, town, *values))
        if code == '47' and unknown.any():
            selected += unknown
            counts['47-unknown'] = unknown.tolist()
            rows.append((name, '市区町村不明', '', *unknown))
        expected = np.hstack([totals[int(code), list(slot)].sum(axis=0) for slot in SLOTS])
        if not np.array_equal(selected, expected):
            raise ValueError(f'{name}の市区町村と都道府県の集計が一致しません')
        counts[code] = selected.tolist()
    for code, name, *_ in index['cities']:
        if code == '22130':
            continue
        wards = [counts[town] for town, label, *_ in index['towns']
                 if town[:2] == code[:2] and label.startswith(name) and label.endswith('区')]
        if not wards or code in counts:
            raise ValueError(f'政令市の区を確認してください: {name}')
        counts[code] = np.sum(wards, axis=0).tolist()
    counts['jp'] = np.hstack([totals[0, list(slot)].sum(axis=0) for slot in SLOTS]).tolist()
    return counts, rows


def write_town_report(counts: dict, rows: list):
    data = {'firstYear': FIRST_YEAR, 'lastYear': LAST_YEAR, 'counts': counts}
    (ROOT / 'lib/data/weekday-towns.json').write_text(json.dumps(data, separators=(',', ':')) + '\n', encoding='utf-8')
    output = ROOT / f'public/data/lp/weekday-towns-{FIRST_YEAR}-{LAST_YEAR}.csv'
    with output.open('w', encoding='utf-8-sig', newline='') as stream:
        writer = csv.writer(stream, lineterminator='\n')
        writer.writerow(['都道府県', '市区町村', '市区町村コード（5桁・浜松市は全市）', '開始年', '終了年',
                         '平日（土日祝・高速道路等・位置不明を除く）7〜8時台の人身事故（件）',
                         '7〜8時台のうち歩行者関与（件）', '7〜8時台のうち自転車関与（件・歩行者と重複あり）',
                         '平日14〜16時台の人身事故（件）', '14〜16時台のうち歩行者関与（件）',
                         '14〜16時台のうち自転車関与（件・歩行者と重複あり）',
                         '出典（警察庁 交通事故統計情報のオープンデータ）', '集計・加工'])
        for prefecture, town, code, *values in rows:
            writer.writerow([prefecture, town, code, FIRST_YEAR, LAST_YEAR, *values, SOURCE, 'PathGuardian'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    directory = parser.parse_args().directory
    records = load({year: str(directory / f'honhyo_{year}.csv') for year in range(FIRST_YEAR, LAST_YEAR + 1)})
    totals, towns = aggregate(records)
    index = json.loads((ROOT / 'public/data/accidents/areas.json').read_text(encoding='utf-8'))
    regions = [('jp', '全国')] + [(row[0], row[1]) for row in index['prefectures']]
    if [code for code, _ in regions[1:]] != [f'{i:02}' for i in range(1, 48)]:
        raise ValueError('都道府県リストを確認してください')
    expected = [0] + [row[3] for row in index['prefectures']]
    if np.bincount(records.area // 1000).tolist() != expected:
        raise ValueError('地図と本票で都道府県別の全日件数が異なります')

    write_grid(grid_counts(records), totals)
    write_town_report(*town_report(totals, towns, index))
    hours = {code: totals[i].tolist() for i, (code, _) in enumerate(regions)}
    data = {'firstYear': FIRST_YEAR, 'lastYear': LAST_YEAR, 'hours': hours}
    (ROOT / 'lib/data/weekday-accidents.json').write_text(json.dumps(data, separators=(',', ':')) + '\n', encoding='utf-8')
    output = ROOT / f'public/data/lp/weekday-accidents-{FIRST_YEAR}-{LAST_YEAR}.csv'
    with output.open('w', encoding='utf-8-sig', newline='') as stream:
        writer = csv.writer(stream, lineterminator='\n')
        writer.writerow(['地域', '開始年', '終了年', '発生時（時台）', '人身事故（件・土日祝と高速道路等と位置不明を除く）',
                         'うち歩行者関与（件）', 'うち自転車関与（件・歩行者と重複あり）', '出典（警察庁 交通事故統計情報のオープンデータ）', '集計・加工'])
        for code, name in regions:
            for hour, counts in enumerate(hours[code]):
                writer.writerow([name, FIRST_YEAR, LAST_YEAR, hour, *counts, SOURCE, 'PathGuardian'])


if __name__ == '__main__':
    main()
