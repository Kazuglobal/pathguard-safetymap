"""紹介HP(/lp)の「うちの町では、何時に多い？」の数字を、警察庁の本票 CSV から作る。

出すもの(市区町村 × 0〜23時の件数だけ。地点や個人にかかわる値は出さない):
  public/data/lp/town-hours/<都道府県コード>.json   市区町村ごとの件数
  lib/data/lp-town-hours.json                       全国の件数・都道府県の一覧・出典

数え方:
  - 本票(資料区分=1)のうち、発生年が 2019〜2025 の人身事故
  - 「歩いている人」= 当事者A・Bのどちらかが歩行者(61)
  - 「自転車」       = 当事者A・Bのどちらかが自転車(51・52)
  - 年齢の区分は「0〜24歳」までしか分からないので、子どもの件数は作らない

使い方:
  python scripts/lp/build-town-hours.py 2019=<honhyo_2019.csv> ... 2025=<honhyo_2025.csv>
"""
import csv
import hashlib
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FIRST_YEAR, LAST_YEAR = 2019, 2025
YEARS = range(FIRST_YEAR, LAST_YEAR + 1)
PEDESTRIAN = {'61'}
BICYCLE = {'51', '52'}
# 全国の件数。rows・inPeriod は scripts/accidents/places/load.py、walk・bike は public/data/accidents/regions/jp.json と同じ値。ずれたら書き出さずに止める
EXPECTED = {'rows': 2182298, 'inPeriod': 2171836, 'walk': 272311, 'bike': 493439}

# 期間の中で番号が変わった市区町村
RENUMBERED = {'40305': '40231'}  # 福岡県 那珂川町 → 那珂川市(2018年10月)
# 浜松市は 2024年1月に7区を3区へ再編した。旧北区は2つの新しい区に分かれ、番号だけでは振り分けられないので、市でまとめる
HAMAMATSU = '22130'
HAMAMATSU_WARDS = {f'22{ward}' for ward in range(131, 141)}
# 沖縄県の 995・996 は、警察庁のコード表に説明がない。県の件数にだけ入れる
UNDEFINED = {'47995', '47996'}
# 北方領土の6村は、警察庁の記録の対象になっていないので、0件とも書かずに一覧から外す
WITHOUT_RECORDS = {f'01{village}' for village in range(695, 701)}


def municipality_of(code: str) -> str | None:
    if code in UNDEFINED:
        return None
    if code in HAMAMATSU_WARDS:
        return HAMAMATSU
    return RENUMBERED.get(code, code)


def count_year(job: tuple[int, str]) -> dict:
    year, path = job
    definition = json.loads((ROOT / f'scripts/accidents/definitions/{year}.json').read_text(encoding='utf-8'))
    with open(path, 'rb') as source:
        if hashlib.file_digest(source, 'sha256').hexdigest() != definition['originalSha256']:
            raise ValueError(f'{year}: 確認済みの CSV と中身が違います')
    columns = definition['columns']
    counts: dict[tuple[str, str | None, str], list[int]] = {}
    rows = in_period = 0
    with open(path, encoding='cp932', newline='') as source:
        for raw in csv.DictReader(source):
            if raw[columns['record_type']].strip() != '1':
                continue
            rows += 1
            occurred, hour = raw[columns['year']].strip(), raw[columns['hour']].strip()
            if not occurred or not hour or int(occurred) not in YEARS:
                continue
            in_period += 1
            parties = {raw[columns[key]].strip().zfill(2) for key in ('party_a', 'party_b')}
            kinds = [kind for kind, codes in (('walk', PEDESTRIAN), ('bike', BICYCLE)) if parties & codes]
            if not kinds:
                continue
            prefecture = definition['prefectureMap'][raw[columns['prefecture']].strip()]
            town = municipality_of(prefecture + raw[columns['municipality']].strip().zfill(3))
            for kind in kinds:
                counts.setdefault((prefecture, town, kind), [0] * 24)[int(hour)] += 1
    return {'rows': rows, 'inPeriod': in_period, 'counts': counts}


def towns_of(prefecture: str, names: dict[str, list[str]]) -> list[str]:
    """いまの市区町村の番号。政令指定都市は区で、浜松市だけは市で数える"""
    own = {code: name for code, (_, name) in names.items() if code.startswith(prefecture)}
    result: dict[str, str] = {}
    for code in sorted(own):
        name = own[code]
        has_wards = any(other_name.startswith(name) and other_name.endswith('区') for other_name in own.values() if other_name != name)
        if code in HAMAMATSU_WARDS or code in WITHOUT_RECORDS or (has_wards and code != HAMAMATSU):
            continue
        # 一覧には、市になる前の古い番号が同じ名前で残っていることがある(富谷市)。新しい番号(小さい方)を使う
        if name in result.values():
            continue
        result[code] = name
    return list(result)


def add(target: list[int], values: list[int]) -> None:
    for hour, value in enumerate(values):
        target[hour] += value


def main() -> None:
    paths = dict(argument.split('=', 1) for argument in sys.argv[1:])
    if set(paths) != {str(year) for year in YEARS}:
        raise SystemExit(f'{FIRST_YEAR}〜{LAST_YEAR} の CSV を「年=パス」で渡してください')
    with ProcessPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(count_year, [(int(year), path) for year, path in sorted(paths.items())]))

    names = json.loads((ROOT / 'lib/geocoding/gsi-municipalities.json').read_text(encoding='utf-8'))
    national = {'walk': [0] * 24, 'bike': [0] * 24}
    prefectures: dict[str, dict] = {}
    for result in results:
        for (prefecture, town, kind), values in result['counts'].items():
            entry = prefectures.setdefault(prefecture, {'walk': [0] * 24, 'bike': [0] * 24, 'towns': {}})
            add(entry[kind], values)
            add(national[kind], values)
            if town is None:
                continue
            if town not in names:
                raise ValueError(f'市区町村の一覧にない番号です: {town}')
            add(entry['towns'].setdefault(town, {'walk': [0] * 24, 'bike': [0] * 24})[kind], values)

    actual = {
        'rows': sum(result['rows'] for result in results),
        'inPeriod': sum(result['inPeriod'] for result in results),
        'walk': sum(national['walk']),
        'bike': sum(national['bike']),
    }
    if actual != EXPECTED:
        raise ValueError(f'アプリの公開データと件数が合いません: {actual}')

    target = ROOT / 'public/data/lp/town-hours'
    target.mkdir(parents=True, exist_ok=True)
    listed = []
    for code in sorted(prefectures):
        entry = prefectures[code]
        name = next(value[0] for key, value in names.items() if key.startswith(code))
        # 7年間に一度も記録のない町も、0件として入れる(一覧にないと、住んでいる人がさがせない)
        current = towns_of(code, names)
        if missing := set(entry['towns']) - set(current):
            raise ValueError(f'{name}: いまの市区町村にない番号です: {sorted(missing)}')
        nothing = {'walk': [0] * 24, 'bike': [0] * 24}
        towns = [[town, names[town][1], *(entry['towns'].get(town, nothing)[kind] for kind in ('walk', 'bike'))] for town in current]
        listed.append([code, name])
        write(target / f'{code}.json', {'name': name, 'walk': entry['walk'], 'bike': entry['bike'], 'towns': towns})
    write(ROOT / 'lib/data/lp-town-hours.json', {
        'firstYear': FIRST_YEAR, 'lastYear': LAST_YEAR, 'walk': national['walk'], 'bike': national['bike'], 'prefectures': listed,
    })
    sizes = [path.stat().st_size for path in target.glob('*.json')]
    print(json.dumps({**actual, 'prefectures': len(listed), 'towns': sum(len(towns_of(code, names)) for code in prefectures),
                      'bytes': sum(sizes), 'largest': max(sizes)}, ensure_ascii=False))


def write(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')


if __name__ == '__main__':
    main()
