-- The last completed outcome may predate failure classification.
ALTER TABLE discovery_boards ADD COLUMN last_error_code TEXT
    CHECK (last_error_code IN ('not_found', 'timeout', 'rate_limit', 'request', 'invalid_response', 'limit', 'database'));
