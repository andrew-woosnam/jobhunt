-- Existing rows and new discoveries start pending. Only an exclusion has a reason.
ALTER TABLE discovered_postings ADD COLUMN screening_decision TEXT;
ALTER TABLE discovered_postings ADD COLUMN exclusion_reason TEXT;
ALTER TABLE discovered_postings ADD COLUMN screening_version INTEGER CHECK (
    (screening_version IS NULL AND screening_decision IS NULL AND exclusion_reason IS NULL)
    OR (typeof(screening_version) = 'integer' AND screening_version >= 0 AND (
        (screening_decision IS 'retain' AND exclusion_reason IS NULL)
        OR (screening_decision IS 'exclude' AND exclusion_reason IS NOT NULL AND length(trim(exclusion_reason)) > 0)
    ))
);

-- Match the processor's range and ordering even when the pending inbox is empty.
CREATE INDEX discovered_postings_screening ON discovered_postings (
    coalesce(screening_version, -1), discovered_at, provider, board_token, posting_id
);

-- Title is the only screening input. Invalidate it without storing a second copy.
CREATE TRIGGER discovered_postings_title_changed
AFTER UPDATE OF title ON discovered_postings
WHEN NEW.title IS NOT OLD.title AND NEW.screening_version IS NOT NULL
BEGIN
    UPDATE discovered_postings
    SET screening_decision = NULL, exclusion_reason = NULL, screening_version = NULL
    WHERE provider = NEW.provider AND board_token = NEW.board_token AND posting_id = NEW.posting_id;
END;
