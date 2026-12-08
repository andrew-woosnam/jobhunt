-- Existing failures have unknown causes and require review; do not infer retryability.
ALTER TABLE application_forms ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count >= 0);
ALTER TABLE application_forms ADD COLUMN retry_state TEXT CHECK(retry_state IN ('Pending','Exhausted','Review'));
ALTER TABLE application_forms ADD COLUMN next_retry_at TEXT;
ALTER TABLE application_forms ADD COLUMN attempt_token TEXT;
