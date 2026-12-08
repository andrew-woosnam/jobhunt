ALTER TABLE listings ADD COLUMN salary_min INTEGER CHECK (salary_min >= 0);
ALTER TABLE listings ADD COLUMN salary_max INTEGER CHECK (salary_max >= 0);
ALTER TABLE listings ADD COLUMN last_checked_at TEXT;
