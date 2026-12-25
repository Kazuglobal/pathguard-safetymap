CREATE INDEX IF NOT EXISTS accident_locations_coordinates
  ON accident_locations(version, latitude, longitude);
