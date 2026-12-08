-- Calendar dates must not acquire invented times or timezones.
-- Retain timestamp TEXT verbatim; new timestamp writes use UTC ISO 8601.
ALTER TABLE listings ADD COLUMN closed_on TEXT;
ALTER TABLE listings ADD COLUMN dismissed_on TEXT;
ALTER TABLE listings ADD COLUMN last_checked_on TEXT;
ALTER TABLE application_forms ADD COLUMN checked_on TEXT;

UPDATE listings SET closed_on = closed_at, closed_at = NULL
WHERE closed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';
UPDATE listings SET dismissed_on = dismissed_at, dismissed_at = NULL
WHERE dismissed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';
UPDATE listings SET last_checked_on = last_checked_at, last_checked_at = NULL
WHERE last_checked_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';
UPDATE application_forms SET checked_on = checked_at, checked_at = NULL
WHERE checked_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';
