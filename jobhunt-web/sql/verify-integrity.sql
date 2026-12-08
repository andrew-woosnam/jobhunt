-- Read-only post-migration checks. Never commit operational query output.
-- Expected: no FK rows, zero duplicate/orphan counts, exactly one field_count column.
PRAGMA foreign_key_check;

SELECT count(*) AS duplicate_application_identities FROM (
  SELECT listing_id FROM applications GROUP BY listing_id HAVING count(*) > 1
);
SELECT count(*) AS duplicate_question_identities FROM (
  SELECT listing_id, field_id FROM application_questions
  GROUP BY listing_id, field_id HAVING count(*) > 1
);
SELECT count(*) AS orphan_form_records FROM application_forms f
LEFT JOIN listings l ON l.id = f.listing_id WHERE l.id IS NULL;

SELECT name FROM pragma_table_info('listings') WHERE name = 'retrieved_field_count';
SELECT name FROM pragma_table_info('application_forms') WHERE name = 'field_count';

-- Coverage inconsistencies are actionable retrieval/import work, not proof of closure.
-- Nonzero results here require review; they do not imply structural corruption.
SELECT count(*) AS retrieved_forms_with_missing_or_mismatched_fields
FROM application_forms f
WHERE f.status = 'Retrieved' AND (
  f.field_count IS NULL OR f.field_count != (
    SELECT count(*) FROM application_questions q WHERE q.listing_id = f.listing_id
  )
);
