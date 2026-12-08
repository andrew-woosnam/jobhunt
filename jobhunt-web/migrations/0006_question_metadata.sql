ALTER TABLE application_questions ADD COLUMN type TEXT;
ALTER TABLE application_questions ADD COLUMN required INTEGER CHECK (required IN (0, 1));
ALTER TABLE application_questions ADD COLUMN instructions TEXT;
ALTER TABLE application_questions ADD COLUMN options TEXT;
