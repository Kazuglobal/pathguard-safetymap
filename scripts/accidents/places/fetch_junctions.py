"""OpenStreetMap から、名前のある信号・交差点・踏切を集める(出典: © OpenStreetMap contributors, ODbL)。

  python -m scripts.accidents.places.fetch_junctions <保存先のフォルダ>

Geofabrik が公開している検索サービス(Postpass)に、日本を1度四方の箱に分けて1つずつ問い合わせる。
途中で止まっても、取れた箱は残り、続きから始まる。
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

HOST = 'https://postpass.geofabrik.de/api/interpreter'
# 事故の記録がある箱(南西の角の緯度・経度)
BOXES = [(int(a), int(b)) for a, b in (pair.split(',') for pair in '''
24,122 24,123 24,124 24,125 25,131 26,126 26,127 26,128 27,127 27,128 27,129 27,142 28,129 28,130 30,129 30,130 30,131 31,129 31,130 31,131 32,128
32,129 32,130 32,131 32,132 32,133 33,129 33,130 33,131 33,132 33,133 33,134 33,135 33,136 33,139 34,129 34,130 34,131 34,132 34,133 34,134 34,135
34,136 34,137 34,138 34,139 35,130 35,131 35,132 35,133 35,134 35,135 35,136 35,137 35,138 35,139 35,140 36,133 36,136 36,137 36,138 36,139 36,140
37,136 37,137 37,138 37,139 37,140 37,141 38,138 38,139 38,140 38,141 39,139 39,140 39,141 39,142 40,139 40,140 40,141 41,139 41,140 41,141 41,143
42,139 42,140 42,141 42,142 42,143 42,144 43,140 43,141 43,142 43,143 43,144 43,145 44,141 44,142 44,143 44,144 44,145 45,141 45,142'''.split())]



def query(south: int, west: int) -> str:
    return f"""
        SELECT osm_type, osm_id, COALESCE(tags->>'name:ja', tags->>'name') AS name, tags->>'railway' = 'level_crossing' AS crossing, ST_Centroid(geom) AS geom
        FROM postpass_pointpolygon
        WHERE geom && ST_MakeEnvelope({west - 0.01}, {south - 0.01}, {west + 1.01}, {south + 1.01}, 4326) AND tags ? 'name'
          AND (tags->>'highway' = 'traffic_signals' OR tags ? 'junction' OR tags->>'railway' = 'level_crossing')"""


def fetch(box: tuple[int, int]) -> dict:
    request = urllib.request.Request(HOST, data=urllib.parse.urlencode({'data': query(*box)}).encode(), headers={'User-Agent': 'intersection-name-lookup/1.0'})
    answer = json.loads(urllib.request.urlopen(request, timeout=120).read())
    points = []
    for feature in answer['features']:
        longitude, latitude = feature['geometry']['coordinates']
        about = feature['properties']
        points.append([f"{about['osm_type']}{about['osm_id']}", about['name'], bool(about['crossing']), latitude, longitude])
    return {'timestamp': answer['postpass_properties']['timestamp'], 'points': sorted(points)}


def main(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    for number, box in enumerate(BOXES, 1):
        path = folder / f'{box[0]}_{box[1]}.json'
        if path.exists():
            continue
        for attempt in range(5):
            try:
                answer = fetch(box)
                break
            except (OSError, ValueError, KeyError) as error:
                print(f'{box}: {type(error).__name__} {str(error)[:80]}', flush=True)
                time.sleep(5 * 2 ** attempt)
        else:
            raise SystemExit(f'{box} が取れませんでした。時間をおいて、もう一度流してください')
        part = path.with_suffix('.part')
        part.write_text(json.dumps(answer, ensure_ascii=False), encoding='utf-8')
        part.replace(path)
        print(f'{number}/{len(BOXES)} {box}: {len(answer["points"])} 点 ({time.monotonic() - started:.0f}秒)', flush=True)
        time.sleep(1)
    print(f'すべて取れました: {len(BOXES)} 箱')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
