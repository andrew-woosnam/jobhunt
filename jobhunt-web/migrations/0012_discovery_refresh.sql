-- An old attempt is not evidence of success. NULL next_check_at is immediately due.
ALTER TABLE discovery_boards ADD COLUMN last_success_at TEXT;
ALTER TABLE discovery_boards ADD COLUMN next_check_at TEXT;
ALTER TABLE discovery_boards ADD COLUMN last_result TEXT
    CHECK (last_result IN ('success', 'deferred', 'failed'));
-- While claimed, next_check_at is the lease expiry. Keep the previous result until completion.
ALTER TABLE discovery_boards ADD COLUMN attempt_token TEXT;
