import unittest
from types import SimpleNamespace

import numpy as np

from scripts.accidents.places.weekday_hours import grid_counts


class WeekdayGrid(unittest.TestCase):
    """公開する静的な全国図の区画集計。"""

    def test_south_and_west_inclusive_no_double_counting_or_day_off(self):
        # 境目の北緯36.05度、東経140.0625度はそれぞれ北・東の区画に入る。
        records = SimpleNamespace(
            latitude=np.array([36, 36, 36.05, 36, 36, 36, 36, 0, 36, 36, 36]),
            longitude=np.array([140, 140, 140, 140.0625] + [140] * 7),
            hour=np.array([7, 8, 14, 16, 9, 13, 17, 7, 8, 15, 15]),
            route=np.array([0] * 8 + [40000, 59999, 0]),
            day_off=np.array([False] * 10 + [True]),
        )
        counts = grid_counts(records)
        self.assertEqual(counts.sum(axis=(0, 1)).tolist(), [2, 2])
        self.assertEqual(counts[240, 288].tolist(), [2, 0])
        self.assertEqual(counts[241, 288].tolist(), [0, 1])
        self.assertEqual(counts[240, 289].tolist(), [0, 1])

    def test_does_not_silently_clip_records_at_the_edge_of_the_figure(self):
        records = SimpleNamespace(latitude=np.array([23.9]), longitude=np.array([125.0]),
                                  hour=np.array([15]), route=np.array([0]), day_off=np.array([False]))
        with self.assertRaises(ValueError):
            grid_counts(records)
