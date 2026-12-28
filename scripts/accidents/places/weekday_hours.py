"""警察庁の本票から平日・時間別の件数を再集計する。

python -m scripts.accidents.places.weekday_hours <honhyo_2019.csv 〜 honhyo_2025.csv を置いたディレクトリ>
原本は https://www.npa.go.jp/publications/statistics/koutsuu/opendata/index_opendata.html
"""

import argparse
import csv
import json
from pathlib import Path

import numpy as np

from .load import FIRST_YEAR, LAST_YEAR, ROOT, Accidents, in_japan, is_expressway, load

SOURCE = 'https://www.npa.go.jp/publications/statistics/koutsuu/opendata/index_opendata.html'


def aggregate(records: Accidents) -> np.ndarray:
    """地域（0は全国）×発生時×全件・歩行者・自転車。場所でのグループ化はしない。"""
    located = in_japan(records.latitude, records.longitude)
    rows = located & ~is_expressway(records.route) & ~records.day_off
    region = records.area[rows] // 1000
    hour = records.hour[rows]
    if not (np.all((region >= 1) & (region <= 47)) and np.all((hour >= 0) & (hour < 24))):
        raise ValueError('都道府県または発生時が範囲外です')

    def counts(index: np.ndarray) -> np.ndarray:
        return np.bincount(index, minlength=48 * 24).reshape(48, 24)

    cells = region * 24 + hour
    totals = np.stack([counts(cells), counts(cells[records.pedestrian[rows]]), counts(cells[records.bicycle[rows]])], axis=-1)
    totals[0] = totals[1:].sum(axis=0)
    return totals


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    directory = parser.parse_args().directory
    records = load({year: str(directory / f'honhyo_{year}.csv') for year in range(FIRST_YEAR, LAST_YEAR + 1)})
    totals = aggregate(records)
    index = json.loads((ROOT / 'public/data/accidents/areas.json').read_text(encoding='utf-8'))
    regions = [('jp', '全国')] + [(row[0], row[1]) for row in index['prefectures']]
    if [code for code, _ in regions[1:]] != [f'{i:02}' for i in range(1, 48)]:
        raise ValueError('都道府県リストを確認してください')
    expected = [0] + [row[3] for row in index['prefectures']]
    if np.bincount(records.area // 1000).tolist() != expected:
        raise ValueError('地図と本票で都道府県別の全日件数が異なります')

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
