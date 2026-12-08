-- Transfer only known legacy retrieval evidence into missing form records.
-- Do not infer retrieval dates or overwrite an authoritative form outcome/count.
INSERT INTO application_forms (listing_id, status, field_count)
SELECT l.id, 'Retrieved', l.retrieved_field_count
FROM listings l
WHERE l.retrieved_field_count IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM application_forms f WHERE f.listing_id = l.id);

-- Abort atomically rather than discard conflicting legacy evidence.
-- Reconcile conflicts explicitly before retrying this migration.
CREATE TABLE _jh059_field_count_guard (
  conflicting_legacy_counts INTEGER NOT NULL CHECK (conflicting_legacy_counts = 0)
);
INSERT INTO _jh059_field_count_guard
SELECT count(*) FROM listings l JOIN application_forms f ON f.listing_id = l.id
WHERE l.retrieved_field_count IS NOT NULL
  AND l.retrieved_field_count IS NOT f.field_count;
DROP TABLE _jh059_field_count_guard;

ALTER TABLE listings DROP COLUMN retrieved_field_count;
