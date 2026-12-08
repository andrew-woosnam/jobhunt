-- Read-only operator report. Pending rows become eligible at next_retry_at;
-- legacy Failed rows have no classified retry state and need source review.
SELECT l.id AS listing_id, l.apply_url, f.status, f.attempt_count,
       coalesce(f.retry_state, 'Unclassified legacy failure') AS retry_state,
       f.checked_at, f.next_retry_at, f.error,
       CASE WHEN f.retry_state='Pending' THEN 'Wait until next_retry_at; run bounded retrieval'
            ELSE 'Inspect source/form evidence; correct cause before explicitly resetting retry state' END AS action
FROM application_forms f JOIN listings l ON l.id=f.listing_id
WHERE f.status='Failed'
ORDER BY CASE f.retry_state WHEN 'Exhausted' THEN 0 WHEN 'Review' THEN 1 ELSE 2 END, l.id;
