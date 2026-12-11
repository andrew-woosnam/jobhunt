WITH source AS MATERIALIZED (
  SELECT json_extract(value, '$.id') AS id,
         json_extract(value, '$.url') AS apply_url,
         json_extract(value, '$.min') AS salary_min,
         json_extract(value, '$.max') AS salary_max
  FROM json_each(?1)
), eligible AS MATERIALIZED (
  SELECT s.id, s.salary_min, s.salary_max
  FROM source s JOIN listings l ON l.id = s.id AND l.apply_url = s.apply_url COLLATE BINARY
  WHERE l.salary_min IS NULL AND l.salary_max IS NULL
    AND typeof(s.salary_min) = 'integer' AND typeof(s.salary_max) = 'integer'
    AND s.salary_min > 0 AND s.salary_max >= s.salary_min
    AND (SELECT count(*) FROM source another WHERE another.id = s.id) = 1
)
UPDATE listings
SET salary_min = eligible.salary_min, salary_max = eligible.salary_max
FROM eligible
WHERE listings.id = eligible.id
  AND (SELECT count(*) FROM eligible) = (SELECT count(*) FROM source)
RETURNING id;
