-- Read-only; run before 0008 only when 0002 and 0005 are already applied.
-- Keep operational query output private. Conflicts require explicit reconciliation.
SELECT count(*) AS conflicting_legacy_counts
FROM listings l JOIN application_forms f ON f.listing_id = l.id
WHERE l.retrieved_field_count IS NOT NULL
  AND l.retrieved_field_count IS NOT f.field_count;

SELECT count(*) AS legacy_counts_to_transfer
FROM listings l
WHERE l.retrieved_field_count IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM application_forms f WHERE f.listing_id = l.id);

PRAGMA foreign_key_check;
