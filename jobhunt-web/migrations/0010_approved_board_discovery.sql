-- Boards are enrolled explicitly after the employer-to-board mapping is verified.
CREATE TABLE discovery_boards (
    provider TEXT NOT NULL CHECK (provider IN ('ashby', 'greenhouse')),
    board_token TEXT NOT NULL COLLATE NOCASE CHECK (length(board_token) BETWEEN 1 AND 100 AND board_token NOT GLOB '*[^A-Za-z0-9_-]*'),
    company_id INTEGER NOT NULL REFERENCES companies(id),
    last_attempt_at TEXT,
    PRIMARY KEY (provider, board_token),
    UNIQUE (provider, board_token, company_id)
);

-- Evaluation consumes this inbox. Existing listings, drafts and applications keep their identities.
CREATE TABLE discovered_postings (
    provider TEXT NOT NULL,
    board_token TEXT NOT NULL COLLATE NOCASE,
    posting_id TEXT NOT NULL,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    title TEXT NOT NULL,
    apply_url TEXT NOT NULL,
    location TEXT,
    discovered_at TEXT NOT NULL,
    PRIMARY KEY (provider, board_token, posting_id),
    FOREIGN KEY (provider, board_token, company_id) REFERENCES discovery_boards(provider, board_token, company_id)
);

-- Normalize only hosted ATS paths. Query parameters can carry the identity on custom career sites.
CREATE VIEW tracked_ats_urls AS
WITH hosted(url) AS (
    SELECT lower(trim(apply_url)) FROM listings
    WHERE lower(trim(apply_url)) LIKE 'https://jobs.ashbyhq.com/%'
       OR lower(trim(apply_url)) LIKE 'https://boards.greenhouse.io/%'
       OR lower(trim(apply_url)) LIKE 'https://job-boards.greenhouse.io/%'
), paths(url) AS (
    SELECT rtrim(substr(url, 1, min(instr(url || '?','?'), instr(url || '#','#')) - 1), '/') FROM hosted
)
SELECT CASE
    WHEN url LIKE 'https://jobs.ashbyhq.com/%/apply' THEN substr(url, 1, length(url) - 6)
    WHEN url LIKE 'https://boards.greenhouse.io/%' THEN 'https://job-boards.greenhouse.io/' || substr(url, length('https://boards.greenhouse.io/') + 1)
    ELSE url END AS canonical_url
FROM paths;
