ALTER TABLE listings ADD COLUMN retrieved_field_count INTEGER CHECK (retrieved_field_count >= 0);
ALTER TABLE application_questions ADD COLUMN disposition TEXT CHECK (disposition IN ('Not Needed', 'Needs Input'));
