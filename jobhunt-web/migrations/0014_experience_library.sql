-- Historical roles are independent of the prospective employer directory.
-- Preserve reduced ISO precision (YYYY or YYYY-MM) as supplied, alongside full dates.
CREATE TABLE candidate_employments (
    id INTEGER PRIMARY KEY,
    employer TEXT NOT NULL CHECK (trim(employer) <> ''),
    role TEXT NOT NULL CHECK (trim(role) <> ''),
    start_date TEXT CHECK (
        start_date GLOB '[0-9][0-9][0-9][0-9]' OR
        date(start_date || '-01', '+0 days') IS start_date || '-01' OR
        date(start_date, '+0 days') IS start_date
    ),
    end_date TEXT CHECK (
        end_date GLOB '[0-9][0-9][0-9][0-9]' OR
        date(end_date || '-01', '+0 days') IS end_date || '-01' OR
        date(end_date, '+0 days') IS end_date
    ),
    context TEXT NOT NULL DEFAULT '',
    -- Reject reversed ranges only when the known precision establishes the order.
    CHECK (substr(start_date, 1, length(end_date)) <= substr(end_date, 1, length(start_date)))
);

CREATE TABLE candidate_experiences (
    id TEXT PRIMARY KEY NOT NULL CHECK (trim(id) <> ''),
    employment_id INTEGER NOT NULL REFERENCES candidate_employments(id),
    title TEXT NOT NULL CHECK (trim(title) <> ''),
    summary TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags) AND json_type(tags) = 'array'),
    caveats TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'needs-detail' CHECK (status IN ('verified', 'needs-detail')),
    sources TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) CHECK (
        created_at IS strftime('%Y-%m-%dT%H:%M:%SZ', created_at, '+0 days') OR
        created_at IS strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '+0 days')
    ),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) CHECK (
        updated_at IS strftime('%Y-%m-%dT%H:%M:%SZ', updated_at, '+0 days') OR
        updated_at IS strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, '+0 days')
    ),
    archived_at TEXT CHECK (
        archived_at IS strftime('%Y-%m-%dT%H:%M:%SZ', archived_at, '+0 days') OR
        archived_at IS strftime('%Y-%m-%dT%H:%M:%fZ', archived_at, '+0 days')
    )
);

-- SQLite CHECK expressions cannot query json_each.
CREATE TRIGGER candidate_tags_insert
BEFORE INSERT ON candidate_experiences
WHEN EXISTS (SELECT 1 FROM json_each(NEW.tags) WHERE type <> 'text')
BEGIN
    SELECT RAISE(ABORT, 'Experience tags must be strings');
END;

CREATE TRIGGER candidate_tags_update
BEFORE UPDATE OF tags ON candidate_experiences
WHEN EXISTS (SELECT 1 FROM json_each(NEW.tags) WHERE type <> 'text')
BEGIN
    SELECT RAISE(ABORT, 'Experience tags must be strings');
END;
