"""Build the separate weather overlay. Only national grid totals are published.

Use the NPA 2025 main form (honhyo_2025.csv) from
https://www.npa.go.jp/publications/statistics/koutsuu/opendata/2025/opendata_2025.html
and its codebook, pp. 42 and 45. Rows from earlier occurrence years are excluded.
Run with python scripts/accidents/replay_conditions.py INPUT.csv OUTPUT.json
"""
import csv
import hashlib
import json
import math
import sys
from collections import defaultdict
from pathlib import Path


def coordinate(value, kind):
    if kind == 'decimal':
        result = float(value)
    elif kind == 'dms':
        n = int(value)
        degrees, minutes, seconds = n // 10000000, n // 100000 % 100, n % 100000 / 1000
        if n < 0 or minutes >= 60 or seconds >= 60:
            raise ValueError('Invalid DMS coordinate')
        result = degrees + minutes / 60 + seconds / 3600
    else:
        raise ValueError('Explicit coordinate format required')
    if not math.isfinite(result):
        raise ValueError('Invalid coordinate')
    return result


def build(source):
    definition = json.loads((Path(__file__).parent / 'definitions/2025.json').read_text(encoding='utf8'))
    with source.open('rb') as original:
        if hashlib.file_digest(original, 'sha256').hexdigest() != definition['originalSha256']:
            raise ValueError('Not the reviewed 2025 source')
    columns = definition['columns']
    cells = defaultdict(lambda: [0, 0])
    seen = set()
    with source.open(encoding='cp932', newline='') as stream:
        for row in csv.DictReader(stream):
            if row[columns['record_type']] != '1' or row[columns['year']] != '2025':
                continue
            key = tuple(row[columns[k]] for k in ('prefecture', 'station', 'number'))
            if key in seen:
                raise ValueError('Duplicate source record')
            seen.add(key)
            rain = row['天候'] == '3'
            dusk = row['昼夜'] in ('13', '21')
            if not (rain or dusk):
                continue
            lat = coordinate(row[columns['latitude']], 'dms')
            lng = coordinate(row[columns['longitude']], 'dms')
            if 20 <= lat <= 46 and 122 <= lng <= 154:
                # 1/400 degree cells. Each record counts once per applicable filter.
                totals = cells[int(lat * 400) * 100000 + int(lng * 400)]
                totals[0] += rain
                totals[1] += dusk
    return [[key, *cells[key]] for key in sorted(cells)]


if __name__ == '__main__':
    rows = build(Path(sys.argv[1]))
    print('Cells, rain and dusk totals:', len(rows), sum(r[1] for r in rows), sum(r[2] for r in rows))
    with open(sys.argv[2], 'x', encoding='utf8', newline='\n') as out:
        chunks = (json.dumps(rows[i:i+200], separators=(',', ':'))[1:-1] for i in range(0, len(rows), 200))
        out.write('[\n' + ',\n'.join(chunks) + '\n]\n')
