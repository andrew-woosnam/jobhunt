CREATE TABLE application_forms (
    listing_id INTEGER PRIMARY KEY REFERENCES listings(id),
    status TEXT NOT NULL CHECK (status IN ('Retrieved', 'Failed', 'Unsupported ATS')),
    checked_at TEXT,
    field_count INTEGER CHECK (field_count >= 0),
    error TEXT
);
