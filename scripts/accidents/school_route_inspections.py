"""文部科学省公表の通学路合同点検の別表を比較する。要 Poppler (pdftotext)。
下の公表資料を保存し、python scripts/accidents/school_route_inspections.py 2025.pdf 2026.pdf
"""
import argparse
import csv
import json
import re
import subprocess
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PREVIOUS = 'https://www.mext.go.jp/content/20250627-mxt_kyousei01-000043403-03.pdf#page=4'
CURRENT = 'https://www.mext.go.jp/content/20260626-mxt_kyousei01-000050701-03.pdf'


def read_report(file: Path, page: int, era_year: int) -> dict[str, tuple[int, int]]:
    """実施機関別の内訳は重複する。全体の必要箇所、対策済、暫定対策を含む対策済だけを使う。"""
    text = subprocess.check_output([
        'pdftotext', '-f', str(page), '-l', str(page), '-layout', '-enc', 'UTF-8', str(file.resolve()), '-',
    ]).decode('utf-8')
    if f'令和{era_year}年3月末時点' not in re.sub(r'\s', '', unicodedata.normalize('NFKC', text)):
        raise ValueError(f'別表の対象年月が異なります: {file.name}')
    rows = {}
    for line in text.splitlines():
        match = re.fullmatch(r'([^\d]+?)\s+(\d+(?:\s+\d+){8})', line.replace(',', '').strip())
        if not match:
            continue
        name = re.sub(r'\s', '', match[1])
        needed, done, including_temporary, *_ = map(int, match[2].split())
        if name in rows or not 0 <= done <= including_temporary == needed:
            raise ValueError(f'重複行または想定外の対応状況です: {name}')
        rows[name] = (needed, done)
    total = rows.pop('合計')
    if len(rows) != 47 or tuple(map(sum, zip(*rows.values()))) != total:
        raise ValueError('47都道府県の集計が原表の合計と一致しません')
    return {'全国': total, **rows}


def build(previous: Path, current: Path) -> None:
    old = read_report(previous, 4, 7)
    new = read_report(current, 1, 8)
    data = ROOT / 'lib/data'
    regions = json.loads((data / 'lp-town-hours.json').read_text(encoding='utf-8'))['prefectures']
    counts = {}
    lines = []
    for code, name in [['jp', '全国'], *regions]:
        required, completed = new[name]
        prior_required, prior = old[name]
        if prior_required != required or prior > completed:
            raise ValueError(f'対象または対策済箇所を原表で確認してください: {name}')
        counts[code] = dict(required=required, completed2025=prior, completed2026=completed)
        lines.append([name, required, prior, completed, completed - prior, required - completed,
                      PREVIOUS, CURRENT, 'PathGuardian'])
    report = dict(previous=PREVIOUS, current=CURRENT, counts=counts)
    (data / 'school-route-inspections.json').write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    with (ROOT / 'public/data/lp/school-route-inspections-2026-03.csv').open(
            'w', encoding='utf-8-sig', newline='') as out:
        writer = csv.writer(out, lineterminator='\n')
        writer.writerow(['地域', '市町村立小学校の通学路合同点検の対策必要箇所数', '2025年3月末対策済（暫定を除く）',
                         '2026年3月末対策済（暫定を除く）', '対策済の前年差', '2026年3月末暫定対策の箇所数',
                         '出典（文部科学省ほか・2025年）', '出典（文部科学省ほか・2026年）', '編集・加工'])
        writer.writerows(lines)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('previous', type=Path)
    parser.add_argument('current', type=Path)
    args = parser.parse_args()
    build(args.previous, args.current)
