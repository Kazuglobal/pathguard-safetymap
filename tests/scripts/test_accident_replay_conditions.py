import json
import unittest
from pathlib import Path

from scripts.accidents.replay_conditions import coordinate

DEFINITION = Path(__file__).resolve().parents[2] / 'scripts/accidents/definitions/2025.json'


class CoordinateTest(unittest.TestCase):
    def test_reads_degrees_minutes_seconds_and_decimals(self):
        self.assertAlmostEqual(coordinate('355915456', 'dms'), 35 + 59 / 60 + 15.456 / 3600)
        self.assertAlmostEqual(coordinate('1395915456', 'dms'), 139 + 59 / 60 + 15.456 / 3600)
        self.assertEqual(coordinate('0', 'dms'), 0)
        self.assertEqual(coordinate('35.5', 'decimal'), 35.5)

    def test_rejects_values_that_are_not_coordinates(self):
        for value, kind in (('356015456', 'dms'), ('355960000', 'dms'), ('-1', 'dms'), ('nan', 'decimal'), ('35.5', '')):
            with self.subTest(value=value, kind=kind), self.assertRaises(ValueError):
                coordinate(value, kind)

    def test_source_definition_covers_every_prefecture(self):
        definition = json.loads(DEFINITION.read_text(encoding='utf-8'))
        self.assertEqual(definition['coordinateFormat'], 'dms')
        self.assertEqual(set(definition['prefectureMap'].values()), {str(n).zfill(2) for n in range(1, 48)})


if __name__ == '__main__':
    unittest.main()
