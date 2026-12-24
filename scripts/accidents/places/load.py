"""警察庁「本票」CSV を読む。列は見出しの名前で引き、内容(SHA-256)を確認した原本だけを受け付ける。"""
import hashlib
import io
import json
from dataclasses import dataclass, fields
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
FIRST_YEAR, LAST_YEAR = 2019, 2025

# 全国の件数。本票の公表値と合わないときは書き出さずに止める(scripts/lp/build-town-hours.py と同じ値)
EXPECTED_ROWS = 2_182_298
EXPECTED_IN_PERIOD = 2_171_836

HEADERS = {
    'prefecture': '都道府県コード', 'municipality': '市区町村コード', 'outcome': '事故内容', 'route': '路線コード',
    'year': '発生日時　　年', 'hour': '発生日時　　時', 'daylight': '昼夜', 'weather': '天候', 'shape': '道路形状', 'signal': '信号機',
    'accident_type': '事故類型', 'age_a': '年齢（当事者A）', 'age_b': '年齢（当事者B）',
    'party_a': '当事者種別（当事者A）', 'party_b': '当事者種別（当事者B）',
    'latitude': '地点　緯度（北緯）', 'longitude': '地点　経度（東経）', 'weekday': '曜日(発生年月日)', 'holiday': '祝日(発生年月日)',
}
PEDESTRIAN = (61,)
BICYCLE = (51, 52)
YOUNG, ELDERLY = 1, (65, 75)  # 年齢の区分 01 = 0〜24歳(子どもだけは分からない) / 65・75 = 65歳以上
FATAL = 1
NO_SIGNAL = 7
INTERSECTION_SHAPES = (1, 31, 7, 37)  # 交差点と、側端から30m以内の「交差点付近」


@dataclass(frozen=True)
class Accidents:
    """1行 = 1件の人身事故。すべて同じ長さの配列"""
    area: np.ndarray        # 市区町村(JIS 5桁)。本票に書かれた番号のまま
    route: np.ndarray       # 路線コード(上4桁 = 路線、下1桁 = バイパスの区別)
    shape: np.ndarray       # 道路形状
    latitude: np.ndarray
    longitude: np.ndarray
    year: np.ndarray
    hour: np.ndarray
    pedestrian: np.ndarray
    bicycle: np.ndarray
    fatal: np.ndarray
    accident_type: np.ndarray
    dark: np.ndarray
    weather: np.ndarray
    signal: np.ndarray
    young: np.ndarray
    elderly: np.ndarray
    day_off: np.ndarray     # 土・日・祝日

    def __len__(self) -> int:
        return len(self.area)

    def take(self, index: np.ndarray) -> 'Accidents':
        return Accidents(**{field.name: getattr(self, field.name)[index] for field in fields(self)})


def degrees(value: np.ndarray) -> np.ndarray:
    """度分秒(度 × 10^7 + 分 × 10^5 + 秒 × 10^3)を度にする"""
    return value // 10_000_000 + (value // 100_000 % 100) / 60 + (value % 100_000) / 1000 / 3600


def in_japan(latitude: np.ndarray, longitude: np.ndarray) -> np.ndarray:
    return (latitude > 20) & (latitude < 46) & (longitude > 122) & (longitude < 154)


def is_expressway(route: np.ndarray) -> np.ndarray:
    """高速自動車国道と自動車専用道(コード表の 4000〜5999)。歩く人・自転車が通らず、下の道と重なって見えるので分ける"""
    line = route // 10
    return (line >= 4000) & (line < 6000)


def read_year(year: int, path: str) -> tuple[int, dict[str, np.ndarray]]:
    definition = json.loads((ROOT / f'scripts/accidents/definitions/{year}.json').read_text(encoding='utf-8'))
    raw = Path(path).read_bytes()
    if hashlib.sha256(raw).hexdigest() != definition['originalSha256']:
        raise ValueError(f'{year}: 確認済みの原本と中身が違います')
    first, _, body = raw.partition(b'\n')
    header = [name.strip() for name in first.decode('cp932').split(',')]
    # 必要な列だけを数として読む(1年ぶんの全列を文字で持つと、メモリが足りなくなる)
    values = np.loadtxt(io.BytesIO(body), delimiter=',', dtype=np.int64, usecols=[header.index(name) for name in HEADERS.values()], ndmin=2)
    if body.count(b',') != len(values) * (len(header) - 1):
        raise ValueError(f'{year}: 列の数が合わない行があります')
    cell = dict(zip(HEADERS, values.T))
    prefecture = np.zeros(100, dtype=np.int64)
    for code, jis in definition['prefectureMap'].items():
        prefecture[int(code)] = int(jis)
    either = lambda kind, codes: np.isin(cell[f'{kind}_a'], codes) | np.isin(cell[f'{kind}_b'], codes)
    small = lambda value: value.astype(np.int32)
    return len(values), {
        'area': small(prefecture[cell['prefecture']] * 1000 + cell['municipality']),
        'route': small(cell['route']), 'shape': small(cell['shape']), 'year': small(cell['year']), 'hour': small(cell['hour']),
        'latitude': degrees(cell['latitude']), 'longitude': degrees(cell['longitude']),
        'pedestrian': either('party', PEDESTRIAN), 'bicycle': either('party', BICYCLE),
        'fatal': cell['outcome'] == FATAL, 'accident_type': small(cell['accident_type']),
        'dark': cell['daylight'] // 10 == 2, 'weather': small(cell['weather']), 'signal': cell['signal'] != NO_SIGNAL,
        'young': either('age', (YOUNG,)), 'elderly': either('age', ELDERLY),
        'day_off': np.isin(cell['weekday'], (1, 7)) | (cell['holiday'] == 1),
    }


def load(paths: dict[int, str]) -> Accidents:
    """2019〜2025年に起きた人身事故だけを返す。公開ファイルには、前の年までに起きた事故も入っている"""
    if set(paths) != set(range(FIRST_YEAR, LAST_YEAR + 1)):
        raise ValueError(f'{FIRST_YEAR}〜{LAST_YEAR} の CSV をすべて渡してください')
    parts = [read_year(year, path) for year, path in sorted(paths.items())]
    rows = sum(count for count, _ in parts)
    every = Accidents(**{name: np.concatenate([values[name] for _, values in parts]) for name in parts[0][1]})
    inside = np.flatnonzero((every.year >= FIRST_YEAR) & (every.year <= LAST_YEAR))
    if (rows, len(inside)) != (EXPECTED_ROWS, EXPECTED_IN_PERIOD):
        raise ValueError(f'本票の件数が確認済みの値と違います: 全 {rows} 件 / 期間内 {len(inside)} 件')
    return every.take(inside)
