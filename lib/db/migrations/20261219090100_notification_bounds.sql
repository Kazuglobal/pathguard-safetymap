-- Derived only from stored (already privacy-adjusted) geometry.
CREATE TABLE notification_bounds (
  route_id TEXT PRIMARY KEY REFERENCES user_routes(id) ON DELETE CASCADE,
  south REAL NOT NULL, north REAL NOT NULL, west REAL NOT NULL, east REAL NOT NULL
);
CREATE INDEX idx_notification_south ON notification_bounds(south, north, west, east)
  WHERE north - south <= 1 AND east - west <= 1;
CREATE INDEX idx_notification_long ON notification_bounds(route_id)
  WHERE north - south > 1 OR east - west > 1;
CREATE VIEW notification_route_extents AS
SELECT r.id AS route_id, min(p.value ->> '$[1]') AS south, max(p.value ->> '$[1]') AS north,
       min(p.value ->> '$[0]') AS west, max(p.value ->> '$[0]') AS east
FROM user_routes r, json_each(r.route_geometry,'$.coordinates') p
WHERE json_extract(r.route_geometry,'$.type')='LineString'
  AND p.type='array' AND json_type(p.value,'$[0]') IN ('integer','real')
  AND json_type(p.value,'$[1]') IN ('integer','real')
GROUP BY r.id HAVING count(*) >= 2;
CREATE TRIGGER notification_bounds_insert AFTER INSERT ON user_routes BEGIN
  INSERT INTO notification_bounds SELECT * FROM notification_route_extents WHERE route_id=NEW.id;
END;
CREATE TRIGGER notification_bounds_update AFTER UPDATE OF route_geometry ON user_routes BEGIN
  DELETE FROM notification_bounds WHERE route_id=OLD.id;
  INSERT INTO notification_bounds SELECT * FROM notification_route_extents WHERE route_id=NEW.id;
END;
INSERT INTO notification_bounds SELECT * FROM notification_route_extents;
