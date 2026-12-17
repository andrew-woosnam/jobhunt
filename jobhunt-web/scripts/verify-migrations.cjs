// Synthetic, in-memory SQLite upgrade checks. Never opens an operational database.
const { DatabaseSync } = require('node:sqlite');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const directory = path.join(__dirname, '..', 'migrations');
const migrations = readdirSync(directory).filter(name => name.endsWith('.sql')).sort();
function apply(db, names) {
  for (const name of names) {
    db.exec('BEGIN');
    try {
      db.exec(readFileSync(path.join(directory, name), 'utf8'));
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}
function database() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}
function checkIntegrity(db) {
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
}

test('all migrations apply on an empty database with valid integrity', () => {
  const db = database();
  try {
    apply(db, migrations);
    checkIntegrity(db);
  } finally { db.close(); }
});

test('experiences preserve partial dates and supplied identities and validate incomplete records', () => {
  const db = database();
  try {
    apply(db, migrations);
    db.exec(`INSERT INTO candidate_employments(id,employer,role,start_date,end_date)
      VALUES (1,'Example','Developer','2021-12','2021'), (2,'Example','Engineer','2022',NULL)`);
    const insert = db.prepare('INSERT INTO candidate_experiences(id,employment_id,title) VALUES (?,?,?)');
    insert.run('EX-001', 1, 'First');
    const row = db.prepare('SELECT * FROM candidate_experiences').get();
    assert.equal(row.id, 'EX-001');
    assert.equal(row.status, 'needs-detail');
    assert.equal(row.tags, '[]');
    assert.equal(row.archived_at, null);
    assert.equal(new Date(row.created_at).toISOString(), row.created_at);
    assert.equal(row.updated_at, row.created_at);
    assert.throws(() => insert.run('EX-001', 2, 'Duplicate'), /UNIQUE/);
    assert.throws(() => insert.run('Missing', 3, 'Other'), /FOREIGN KEY/);
    assert.throws(() => insert.run(' ', 2, 'Blank'), /CHECK/);
    assert.throws(() => insert.run('Untitled', 2, ' '), /CHECK/);
    for (const value of ['2020', '2021-11', '2021-13', '2021-12-32', 'unknown']) {
      assert.throws(() => db.prepare('UPDATE candidate_employments SET end_date=? WHERE id=1').run(value), /CHECK/);
    }
    for (const tags of ['bad', '{}', '["test",42]', '[null]', '[["test"]]']) {
      assert.throws(() => db.prepare('UPDATE candidate_experiences SET tags=?').run(tags), /CHECK|JSON|tags/);
    }
    assert.throws(() => db.exec(`INSERT INTO candidate_experiences(id,employment_id,title,tags)
      VALUES ('test',2,'Test','[false]')`), /tags/);
    assert.throws(() => db.exec("UPDATE candidate_experiences SET status='unknown'"), /CHECK/);
    assert.throws(() => db.exec("UPDATE candidate_experiences SET archived_at='2026-12-10'"), /CHECK/);
    checkIntegrity(db);
  } finally { db.close(); }
});

test('legacy failures keep their outcome and have no invented reason', () => {
  const db = database();
  try {
    apply(db, migrations.filter(name => name < '0013'));
    db.exec(`INSERT INTO companies(id,name,approved) VALUES (1,'Example',1);
      INSERT INTO discovery_boards(provider,board_token,company_id,last_result,next_check_at)
      VALUES ('ashby','test',1,'failed','2026-12-16T18:26:00Z')`);
    const before = db.prepare('SELECT * FROM discovery_boards').get();
    apply(db, migrations.filter(name => name.startsWith('0013')));
    assert.deepEqual({ ...db.prepare('SELECT * FROM discovery_boards').get() }, { ...before, last_error_code: null });
    assert.throws(() => db.exec("UPDATE discovery_boards SET last_error_code='raw exception'"), /CHECK/);
    checkIntegrity(db);
  } finally { db.close(); }
});

test('refresh scheduling preserves legacy attempts and screened postings without assuming success', () => {
  const db = database();
  try {
    apply(db, migrations.filter(name => name < '0012'));
    db.exec(`
      INSERT INTO companies(id, name, approved) VALUES (1, 'Example', 1);
      INSERT INTO discovery_boards(provider, board_token, company_id, last_attempt_at)
        VALUES ('greenhouse', 'example', 1, '2026-12-14T12:26:00Z'), ('ashby', 'untouched', 1, NULL);
      INSERT INTO discovered_postings(provider, board_token, posting_id, company_id, title, apply_url,
        discovered_at, screening_decision, exclusion_reason, screening_version)
        VALUES ('greenhouse', 'example', '42', 1, 'Manager', 'https://example.com/42',
          '2026-12-14T12:26:00Z', 'exclude', 'management', 1);
    `);
    const boards = () => db.prepare('SELECT * FROM discovery_boards ORDER BY provider').all().map(row => ({ ...row }));
    const postings = () => db.prepare('SELECT * FROM discovered_postings').all();
    const original = boards();
    const inbox = postings();
    apply(db, migrations.filter(name => name.startsWith('0012')));
    assert.deepEqual(boards(), original.map(board => ({
      ...board, last_success_at: null, next_check_at: null, last_result: null, attempt_token: null,
    })));
    assert.deepEqual(postings(), inbox);
    assert.throws(() => db.exec("UPDATE discovery_boards SET last_result='unknown'"), /CHECK constraint/);
    checkIntegrity(db);
  } finally { db.close(); }
});

test('posting screening upgrades a populated inbox without deciding or replacing existing rows', () => {
  const db = database();
  try {
    apply(db, migrations.filter(name => name < '0011'));
    db.exec(`
      INSERT INTO companies(id, name, approved) VALUES (1, 'Example', 1);
      INSERT INTO discovery_boards(provider, board_token, company_id) VALUES ('greenhouse', 'example', 1);
      INSERT INTO discovered_postings VALUES
        ('greenhouse', 'example', '42', 1, 'Engineering Manager', 'https://example.com/42', 'Remote', '2026-12-10T18:15:00Z');
    `);
    const posting = () => ({ ...db.prepare('SELECT * FROM discovered_postings').get() });
    const original = posting();
    apply(db, migrations.filter(name => name.startsWith('0011')));
    const pending = { ...original, screening_decision: null, exclusion_reason: null, screening_version: null };
    assert.deepEqual(posting(), pending);
    const save = db.prepare('UPDATE discovered_postings SET screening_decision=?, exclusion_reason=?, screening_version=?');
    for (const invalid of [
      [null, null, 1], [null, 'management', null], ['retain', null, null], ['retain', 'management', 1],
      ['exclude', null, 1], ['exclude', ' ', 1], ['unknown', null, 1], ['retain', null, -1], ['retain', null, 1.5],
    ]) assert.throws(() => save.run(...invalid), /CHECK constraint/);
    assert.deepEqual(posting(), pending);
    save.run('exclude', 'management', 1);
    assert.throws(() => db.exec(`INSERT INTO discovered_postings SELECT * FROM discovered_postings`), /UNIQUE constraint/);
    checkIntegrity(db);
  } finally { db.close(); }
});

test('temporal upgrade preserves date-only precision, exact UTC timestamps and unrelated content', () => {
  const db = database();
  try {
    apply(db, migrations.filter(name => name < '0007'));
    db.exec(`
      INSERT INTO companies(id, name, approved, notes) VALUES (1, 'Synthetic Company', 0, 'Manual decision');
      INSERT INTO listings(id, company_id, title, apply_url, closed_at, dismissed_at, last_checked_at, fit_override)
      VALUES (1, 1, 'Date evidence', 'https://example.com/1', '2026-11-01', '2026-11-02', '2026-11-03', 'Strong'),
        (2, 1, 'Timestamp evidence', 'https://example.com/2', '2026-11-01T23:02:03.123Z', NULL, '2026-11-03T00:00:00Z', NULL);
      INSERT INTO applications(listing_id, applied_on, status) VALUES (1, '2026-10-31', 'Interviewing');
      INSERT INTO application_forms(listing_id, status, checked_at, field_count)
      VALUES (1, 'Retrieved', '2026-11-04', 1), (2, 'Failed', '2026-11-04T12:34:56Z', NULL);
      INSERT INTO application_questions(listing_id, field_id, position, question, draft_answer)
      VALUES (1, 'q', 0, 'Example?', 'Preserved synthetic draft');
    `);
    apply(db, migrations.filter(name => name.startsWith('0007')));
    assert.deepEqual({ ...db.prepare('SELECT closed_on, closed_at, dismissed_on, dismissed_at, last_checked_on, last_checked_at, fit_override FROM listings WHERE id=1').get() }, {
      closed_on: '2026-11-01', closed_at: null, dismissed_on: '2026-11-02', dismissed_at: null,
      last_checked_on: '2026-11-03', last_checked_at: null, fit_override: 'Strong',
    });
    assert.deepEqual({ ...db.prepare('SELECT closed_on, closed_at, last_checked_at FROM listings WHERE id=2').get() }, {
      closed_on: null, closed_at: '2026-11-01T23:02:03.123Z', last_checked_at: '2026-11-03T00:00:00Z',
    });
    assert.deepEqual({ ...db.prepare('SELECT checked_on, checked_at FROM application_forms WHERE listing_id=1').get() }, { checked_on: '2026-11-04', checked_at: null });
    assert.equal(db.prepare('SELECT checked_at FROM application_forms WHERE listing_id=2').get().checked_at, '2026-11-04T12:34:56Z');
    assert.equal(db.prepare('SELECT applied_on FROM applications').get().applied_on, '2026-10-31');
    assert.equal(db.prepare('SELECT draft_answer FROM application_questions').get().draft_answer, 'Preserved synthetic draft');
    assert.equal(db.prepare('SELECT notes FROM companies').get().notes, 'Manual decision');
    checkIntegrity(db);
  } finally { db.close(); }
});

test('field-count upgrade preserves legacy evidence and aborts on authoritative conflicts', () => {
  const db = database();
  try {
    apply(db, migrations.filter(name => name < '0008'));
    db.exec(`
      INSERT INTO companies(id, name) VALUES (1, 'Synthetic Company');
      INSERT INTO listings(id, company_id, title, apply_url, retrieved_field_count)
      VALUES (1, 1, 'Legacy evidence', 'https://example.com/1', 0),
        (2, 1, 'Conflict', 'https://example.com/2', 2),
        (3, 1, 'Unknown', 'https://example.com/3', NULL);
      INSERT INTO application_forms(listing_id, status, field_count, checked_on)
      VALUES (2, 'Failed', NULL, '2026-12-01');
    `);
    const upgrade = migrations.filter(name => name.startsWith('0008'));
    assert.throws(() => apply(db, upgrade), /CHECK constraint/);
    assert.equal(db.prepare('SELECT count(*) AS n FROM application_forms').get().n, 1);
    assert.ok(db.prepare('PRAGMA table_info(listings)').all().some(column => column.name === 'retrieved_field_count'));
    // Explicitly retire only the conflicting legacy evidence, preserving the authoritative failure.
    db.exec('UPDATE listings SET retrieved_field_count = NULL WHERE id = 2');
    apply(db, upgrade);
    assert.equal(db.prepare('SELECT status FROM application_forms WHERE listing_id=1').get().status, 'Retrieved');
    assert.equal(db.prepare('SELECT field_count FROM application_forms WHERE listing_id=1').get().field_count, 0);
    assert.deepEqual({ ...db.prepare('SELECT status, field_count, checked_on FROM application_forms WHERE listing_id=2').get() },
      { status: 'Failed', field_count: null, checked_on: '2026-12-01' });
    assert.equal(db.prepare('SELECT count(*) AS n FROM application_forms WHERE listing_id=3').get().n, 0);
    assert.equal(db.prepare('PRAGMA table_info(listings)').all().some(column => column.name === 'retrieved_field_count'), false);
    checkIntegrity(db);
  } finally { db.close(); }
});
