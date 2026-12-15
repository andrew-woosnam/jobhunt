// Shared by scheduled discovery and the one-off inventory import.
const registeredBoard = `SELECT b.company_id FROM discovery_boards b JOIN companies c ON c.id=b.company_id
  WHERE b.provider=? AND b.board_token=? AND b.company_id=? AND c.approved=1`;

// Reconcile the whole snapshot before limiting inserts so repeat passes advance past earlier rows.
export const novelPostings = `WITH board AS (${registeredBoard}), known_urls AS MATERIALIZED (
    SELECT CASE WHEN canonical_url LIKE 'https://jobs.ashbyhq.com/%/application'
      THEN substr(canonical_url, 1, length(canonical_url) - length('/application'))
      ELSE canonical_url END AS canonical_url FROM tracked_ats_urls
  ), incoming AS (
    SELECT j.value AS posting, board.company_id FROM board, json_each(?) j
  ), novel AS (
    SELECT * FROM incoming
    WHERE json_extract(posting,'$.canonicalUrl') NOT IN (SELECT canonical_url FROM known_urls)
      AND NOT EXISTS (SELECT 1 FROM listings WHERE apply_url IN
        (json_extract(posting,'$.applyUrl'), json_extract(posting,'$.originalUrl')))
      AND NOT EXISTS (SELECT 1 FROM discovered_postings d WHERE d.provider=? AND d.board_token=?
        AND d.posting_id=json_extract(posting,'$.id'))
  )`;
