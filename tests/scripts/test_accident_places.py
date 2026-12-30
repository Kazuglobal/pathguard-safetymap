import sys
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from scripts.accidents.places.build import encode, quiet_towns, record_bits, singles_file  # noqa: E402
from scripts.accidents.places.grouping import group_places, to_metric  # noqa: E402
from scripts.accidents.places.junctions import Junctions, clean_name, match_junctions  # noqa: E402
from scripts.accidents.places.load import Accidents, degrees, is_expressway  # noqa: E402
from scripts.accidents.places.towns import current_area, town_label  # noqa: E402

LATITUDE, LONGITUDE = 36.0, 140.0
METER = 1 / 110_959  # 北緯36度で、南北に1m動く緯度


def north(*meters):
    """基準の点から北へ meters の点"""
    return LATITUDE + np.array(meters) * METER, np.full(len(meters), LONGITUDE)


class Grouping(unittest.TestCase):
    def test_counts_every_accident_once_even_when_circles_overlap(self):
        # 0m の円(-28m の5件・0m・25m)と、50m の円(25m・50m・78m の3件)。25m の事故はどちらの円にも入る
        latitude, longitude = north(-28, -28, -28, -28, -28, 0, 25, 50, 78, 78, 78)
        place, centers = group_places(latitude, longitude)
        self.assertEqual(np.bincount(place).tolist(), [7, 4])
        self.assertEqual(place.tolist(), [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1])
        self.assertEqual(centers[0], 5)

    def test_uses_thirty_metres_and_leaves_single_accidents_out(self):
        self.assertEqual(group_places(*north(0, 29.8))[0].tolist(), [0, 0])
        self.assertEqual(group_places(*north(0, 30.2))[0].tolist(), [-1, -1])

    def test_does_not_depend_on_the_row_order(self):
        random = np.random.default_rng(7)
        latitude, longitude = LATITUDE + random.uniform(0, 400, 300) * METER, LONGITUDE + random.uniform(0, 400, 300) * METER
        place, centers = group_places(latitude, longitude)
        shuffled = random.permutation(300)
        again, again_centers = group_places(latitude[shuffled], longitude[shuffled])
        self.assertEqual(sorted(latitude[centers].tolist()), sorted(latitude[shuffled][again_centers].tolist()))
        self.assertEqual(np.sort(np.bincount(place[place >= 0])).tolist(), np.sort(np.bincount(again[again >= 0])).tolist())

    def test_accepted_centres_are_more_than_one_radius_apart(self):
        random = np.random.default_rng(3)
        latitude, longitude = LATITUDE + random.uniform(0, 300, 400) * METER, LONGITUDE + random.uniform(0, 300, 400) * METER
        centers = to_metric(latitude, longitude)[group_places(latitude, longitude)[1]]
        gaps = np.linalg.norm(centers[:, None] - centers[None], axis=2)
        self.assertGreater(gaps[~np.eye(len(centers), dtype=bool)].min(), 30)


class Records(unittest.TestCase):
    def accident(self, **values):
        base = dict(area=8201, route=60, shape=1, latitude=36.0, longitude=140.0, year=2025, hour=17, pedestrian=True, bicycle=False, fatal=True,
                    accident_type=1, dark=True, weather=3, signal=True, young=True, elderly=False, day_off=False)
        return Accidents(**{key: np.array([value]) for key, value in {**base, **values}.items()})

    def test_layout_matches_the_web_reader(self):
        # tests/unit/lib/accident-rankings.test.ts の「build.py と同じ並び」と同じ事故・同じ文字列
        self.assertEqual(encode(record_bits(self.accident())), 'GjS8')
        self.assertEqual(encode(record_bits(self.accident(year=2019, hour=0, pedestrian=False, fatal=False, dark=False, weather=1, signal=False, shape=14, young=False, day_off=True, accident_type=21))), 'AAEB')

    def test_single_accidents_match_the_web_reader(self):
        # tests/unit/lib/accident-rankings.test.ts の「1件だけの場所のファイル」と同じ2件・同じ文字列。北の事故を先に渡しても、位置の順になる
        bits = np.concatenate([record_bits(self.accident()), record_bits(self.accident(year=2019, hour=0, pedestrian=False, fatal=False, dark=False, weather=1, signal=False, shape=14, young=False, day_off=True, accident_type=21))])
        self.assertEqual(singles_file(8201, np.array([3638076, 3630000]), np.array([14045809, 14040000]), bits), {'code': '08201', 'south': 3630000, 'west': 14040000, 'spots': 'AAAAAAAAEBB-MBaxGjS8'})
        self.assertEqual(singles_file(47375, *(np.array([], dtype=np.int64),) * 3), {'code': '47375', 'south': 0, 'west': 0, 'spots': ''})
        with self.assertRaises(ValueError):
            singles_file(8201, np.array([3000000, 3300000]), np.array([14000000, 14000000]), bits)

    def test_reads_coordinates_and_expressways_as_the_code_book_defines(self):
        self.assertAlmostEqual(degrees(np.array([430607590]))[0], 43 + 6 / 60 + 7.59 / 3600)
        self.assertEqual(is_expressway(np.array([60, 501, 39990, 40010, 59990, 60000, 99000])).tolist(), [False, False, False, True, True, False, False])

    def test_quiet_towns_are_those_with_few_repeated_places(self):
        place = np.array([*range(10), *range(10), 10, 10, -1])
        police = np.array([1101] * 20 + [1102, 1102, 1103])
        self.assertEqual(quiet_towns(place, police, {1101: 'a', 1102: 'b', 1103: 'c'}), {1102, 1103})


class Names(unittest.TestCase):
    def test_keeps_only_usable_intersection_names(self):
        cases = {'大工町交差点': '大工町', '７３０交差点': '730', '本町;Honcho': '本町', ';庚午交番前': '庚午交番前', '向陽台一丁目（病院）': '向陽台一丁目', '高田十字路': '高田十字路',
                 '交差点': '', 'A': '', '歩行者用信号': '', '押ボタン式信号': '', '名称不明第2踏切': ''}
        self.assertEqual({raw: clean_name(raw) for raw in cases}, cases)

    def test_one_junction_names_only_its_busiest_place(self):
        latitude, longitude = north(0)
        position = to_metric(latitude, longitude)
        junctions = Junctions(['大工町'], np.array([False]), position, latitude, longitude, position, np.array([0]))
        places = north(10, -28, 200, 900)
        match = match_junctions(junctions, *places, np.full(4, True), np.full(4, False), 30)
        self.assertEqual(match.own.tolist(), [0, -1, -1, -1])
        self.assertEqual(match.hint.tolist(), [-1, 0, 0, -1])
        self.assertEqual(match.hint_direction.tolist()[1:3], [4, 0])
        self.assertEqual(match.hint_meters.tolist()[1:3], [28, 200])

    def test_town_labels_and_reorganised_wards(self):
        self.assertEqual([town_label(name) for name in ('大工町一丁目', '本町十丁目', '南二十三丁目', '北一条西二丁目', '丁目町', '青柳町')], ['大工町1丁目', '本町10丁目', '南23丁目', '北一条西2丁目', '丁目町', '青柳町'])
        self.assertEqual([current_area(22131, ''), current_area(22135, '初生町'), current_area(22135, '細江町気賀'), current_area(22136, ''), current_area(8201, '')], [22138, 22138, 22139, 22139, 8201])


if __name__ == '__main__':
    unittest.main()
