CREATE INDEX idx_dr_map_user ON danger_reports(round(latitude,3),round(longitude,3));
CREATE INDEX idx_dr_map_guest ON danger_reports(round(latitude,2),round(longitude,2));
CREATE INDEX idx_dr_recent ON danger_reports(created_at DESC);
