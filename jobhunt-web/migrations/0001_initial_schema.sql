-- Migration number: 0001 	 2026-12-03T19:11:00.003Z
CREATE TABLE companies (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK (trim(name) <> ''),
    careers_url TEXT,
    notes TEXT
);

CREATE TABLE listings (
    id INTEGER PRIMARY KEY,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    title TEXT NOT NULL CHECK (trim(title) <> ''),
    apply_url TEXT NOT NULL UNIQUE CHECK (trim(apply_url) <> ''),
    assessed_fit TEXT,
    fit_reason TEXT,
    fit_override TEXT,
    notes TEXT,
    closed_at TEXT,
    dismissed_at TEXT
);

CREATE INDEX listings_company_id ON listings(company_id);

CREATE TABLE applications (
    id INTEGER PRIMARY KEY,
    listing_id INTEGER NOT NULL UNIQUE REFERENCES listings(id),
    applied_on TEXT,
    status TEXT NOT NULL CHECK (trim(status) <> '')
);

CREATE TABLE application_questions (
    id INTEGER PRIMARY KEY,
    listing_id INTEGER NOT NULL REFERENCES listings(id),
    field_id TEXT NOT NULL CHECK (trim(field_id) <> ''),
    position INTEGER NOT NULL CHECK (position >= 0),
    question TEXT NOT NULL CHECK (trim(question) <> ''),
    draft_answer TEXT,
    UNIQUE (listing_id, field_id)
);