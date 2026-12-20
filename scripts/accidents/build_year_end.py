"""Build the small, public prefecture totals for /accidents/year-end.

Run python scripts/accidents/build_year_end.py data/accidents
with the original NPA honhyo_<year>.csv files (flat or in year directories).
https://www.npa.go.jp/publications/statistics/koutsuu/opendata/index_opendata.html
"""
import argparse
import csv
import hashlib
import json
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parents[1] / "lib/accidents/year-end.json"
FIRST, LAST = 2019, 2025
SIDE_DAYS = 25 * 7
HOLIDAY_DAYS = 14


def calendar():
    # -1 means a comparison day. Whole weeks give every weekday equal weight.
    result = {}
    for year in range(FIRST, LAST):
        start = date(year, 12, 25)
        for offset in range(-SIDE_DAYS, HOLIDAY_DAYS + SIDE_DAYS):
            day = start + timedelta(days=offset)
            if day in result:
                raise ValueError("Overlapping seasons")
            result[day] = offset if 0 <= offset < HOLIDAY_DAYS else -1
    return result


def occurrences(path, year):
    definition = json.loads((HERE / "definitions" / f"{year}.json").read_text(encoding="utf8"))
    with path.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != definition["originalSha256"]:
            raise ValueError(f"Unexpected source file for {year}")
    with path.open(encoding="cp932", newline="") as source:
        records = csv.reader(source)
        header = next(records)
        fields = ("record_type", "prefecture", "year", "month", "day")
        kind, pref, y, m, d = [header.index(definition["columns"][key]) for key in fields]
        for row in records:
            if row[kind] != "1":
                continue
            # Late reports can appear in the next year's file. Use the local
            # date of the accident, including records without coordinates.
            day = date(int(row[y]), int(row[m]), int(row[d]))
            yield day, definition["prefectureMap"][row[pref]]


def build(directory):
    days = calendar()
    totals = {f"{i:02}": {"baseline": 0, "daily": [0] * HOLIDAY_DAYS} for i in range(1, 48)}
    observed = set()
    for year in range(FIRST, LAST + 1):
        name = f"honhyo_{year}.csv"
        path = directory / str(year) / name
        for day, code in occurrences(path if path.exists() else directory / name, year):
            if day not in days:
                continue
            observed.add(day)
            if days[day] == -1:
                totals[code]["baseline"] += 1
            else:
                totals[code]["daily"][days[day]] += 1
    if observed != days.keys() or any(not v["baseline"] for v in totals.values()):
        raise ValueError("Incomplete date or prefecture coverage")
    return {
        "firstYear": FIRST,
        "lastYear": LAST,
        "baselineDays": 2 * SIDE_DAYS * (LAST - FIRST),
        "prefectures": totals,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    data = build(parser.parse_args().directory)
    OUTPUT.write_text(json.dumps(data, indent=2) + "\n", encoding="utf8", newline="\n")
