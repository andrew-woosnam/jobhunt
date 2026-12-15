import { env } from 'cloudflare:workers';
import { applyD1Migrations } from 'cloudflare:test';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { discoverApprovedBoard } from '../src/discovery';
import { SCREENING_VERSION, screenOutstandingPostings } from '../src/title-screening-d1';

const db = env.DB;
const idle = { screened: 0, retained: 0, excluded: 0 };
const pending = { screening_decision: null, exclusion_reason: null, screening_version: null };
const retained = { screening_decision: 'retain', exclusion_reason: null, screening_version: SCREENING_VERSION };
const add = (id: string, title: string, board = 'example') => db.prepare(`INSERT INTO discovered_postings
  (provider, board_token, posting_id, company_id, title, apply_url, discovered_at)
  VALUES ('greenhouse', ?, ?, 920, ?, ?, '2026-12-15T12:00:00Z')`).bind(board, id, title, 'https://example.com/' + id);
const outcomes = async () => (await db.prepare(`SELECT posting_id, screening_decision, exclusion_reason, screening_version
  FROM discovered_postings ORDER BY board_token, posting_id`).all()).results;
const eligible = async () => (await db.prepare(`SELECT posting_id FROM discovered_postings
  WHERE screening_decision='retain' AND screening_version=? ORDER BY posting_id`).bind(SCREENING_VERSION).all()).results;

beforeAll(async () => {
  await applyD1Migrations(db, (env as Env & {
    TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  }).TEST_MIGRATIONS);
  await db.batch([
    db.prepare("INSERT INTO companies(id,name,approved) VALUES (920,'Synthetic Employer',1)"),
    db.prepare("INSERT INTO discovery_boards(provider,board_token,company_id) VALUES ('greenhouse','example',920)"),
  ]);
});
afterEach(async () => {
  await db.prepare('DELETE FROM discovered_postings WHERE company_id=920').run();
  await db.prepare("DELETE FROM discovery_boards WHERE company_id=920 AND board_token='second'").run();
});

it('screens only pending discoveries and keeps excluded identities through repeat discovery', async () => {
  const jobs = [{ id: 1, title: 'Engineering Manager' }, { id: 2, title: 'Software Engineer II' }];
  const request = async () => Response.json({ jobs, meta: { total: jobs.length } });
  expect(await discoverApprovedBoard(db, request, () => Date.UTC(2026, 11, 15))).toMatchObject({ added: 2 });
  expect(await outcomes()).toEqual([{ posting_id: '1', ...pending }, { posting_id: '2', ...pending }]);
  expect(await eligible()).toEqual([]);
  expect(await screenOutstandingPostings(db)).toEqual({ screened: 2, retained: 1, excluded: 1 });
  const saved = await outcomes();
  expect(saved).toEqual([
    { posting_id: '1', screening_decision: 'exclude', exclusion_reason: 'management', screening_version: SCREENING_VERSION },
    { posting_id: '2', ...retained },
  ]);
  expect(await screenOutstandingPostings(db)).toEqual(idle);
  jobs.push({ id: 3, title: 'Technical Lead' });
  expect(await discoverApprovedBoard(db, request, () => Date.UTC(2026, 11, 17))).toMatchObject({ duplicates: 2, added: 1 });
  expect(await outcomes()).toEqual([...saved, { posting_id: '3', ...pending }]);
  expect(await eligible()).toEqual([{ posting_id: '2' }]);
  expect(await screenOutstandingPostings(db)).toEqual({ screened: 1, retained: 1, excluded: 0 });
  expect(await eligible()).toEqual([{ posting_id: '2' }, { posting_id: '3' }]);
});

it('bounds each pass and resolves ties by full posting identity, including across boards', async () => {
  await db.batch([
    db.prepare("INSERT INTO discovery_boards(provider,board_token,company_id) VALUES ('greenhouse','second',920)"),
    add('01', 'Sales Engineer', 'second'),
    ...Array.from({ length: 14 }, (_, i) => add(String(14 - i).padStart(2, '0'), 'Backend Engineer')),
  ]);
  expect(await screenOutstandingPostings(db, { limit: 1 })).toEqual({ screened: 1, retained: 1, excluded: 0 });
  expect(await eligible()).toEqual([{ posting_id: '01' }]);
  expect(await screenOutstandingPostings(db)).toEqual({ screened: 12, retained: 12, excluded: 0 });
  expect(await screenOutstandingPostings(db)).toEqual({ screened: 2, retained: 1, excluded: 1 });
  expect((await outcomes()).at(-1)).toMatchObject({ posting_id: '01', exclusion_reason: 'sales_engineering' });
  expect(await screenOutstandingPostings(db)).toEqual(idle);
});

it.each([-1, 0, 1.5, 13, NaN, Infinity])('rejects invalid limit %s', async limit => {
  await expect(screenOutstandingPostings(db, { limit })).rejects.toThrow(/limit/);
});

it('refreshes older versions in both directions and leaves newer results alone', async () => {
  await db.batch([
    add('1', 'Junior Developer'), add('2', 'Software Engineer'), add('3', 'Manager'),
    db.prepare(`UPDATE discovered_postings SET screening_decision='retain',
      screening_version=CASE WHEN posting_id='3' THEN ? ELSE ? END`).bind(SCREENING_VERSION + 1, SCREENING_VERSION - 1),
    db.prepare("UPDATE discovered_postings SET screening_decision='exclude', exclusion_reason='sales' WHERE posting_id='2'"),
  ]);
  expect(await eligible()).toEqual([]);
  expect(await screenOutstandingPostings(db)).toEqual({ screened: 2, retained: 1, excluded: 1 });
  expect(await outcomes()).toEqual([
    { posting_id: '1', screening_decision: 'exclude', exclusion_reason: 'early_career', screening_version: SCREENING_VERSION },
    { posting_id: '2', ...retained },
    { posting_id: '3', ...retained, screening_version: SCREENING_VERSION + 1 },
  ]);
  expect(await eligible()).toEqual([{ posting_id: '2' }]);
  expect(await screenOutstandingPostings(db)).toEqual(idle);
});

it('invalidates only the changed title and never treats its stale decision as eligible', async () => {
  await db.batch([add('1', 'Engineer'), add('2', 'Engineer')]);
  await screenOutstandingPostings(db);
  await db.prepare("UPDATE discovered_postings SET title=title, location='Elsewhere'").run();
  expect(await screenOutstandingPostings(db)).toEqual(idle);
  await db.prepare("UPDATE discovered_postings SET title='Account Executive' WHERE posting_id='1'").run();
  expect(await outcomes()).toEqual([{ posting_id: '1', ...pending }, { posting_id: '2', ...retained }]);
  expect(await eligible()).toEqual([{ posting_id: '2' }]);
  expect(await screenOutstandingPostings(db)).toEqual({ screened: 1, retained: 0, excluded: 1 });
  expect((await outcomes())[0].exclusion_reason).toBe('sales');
});

it('counts each saved decision once across overlapping passes', async () => {
  await db.batch([add('1', 'Software Engineer'), add('2', 'Manager')]);
  const passes = await Promise.all([screenOutstandingPostings(db), screenOutstandingPostings(db)]);
  expect(passes.map(p => p.screened).sort()).toEqual([0, 2]);
  expect(await screenOutstandingPostings(db)).toEqual(idle);
});

it('skips a stale title if another write changes it between selection and persistence', async () => {
  await db.batch([add('1', 'Engineer'), add('2', 'Engineer')]);
  await db.prepare(`CREATE TRIGGER edit_next_title AFTER UPDATE OF screening_version ON discovered_postings
    WHEN NEW.posting_id='1' BEGIN
      UPDATE discovered_postings SET title='Engineering Manager' WHERE posting_id='2';
    END`).run();
  try {
    expect(await screenOutstandingPostings(db)).toEqual({ screened: 1, retained: 1, excluded: 0 });
    expect(await outcomes()).toEqual([{ posting_id: '1', ...retained }, { posting_id: '2', ...pending }]);
    expect(await screenOutstandingPostings(db)).toEqual({ screened: 1, retained: 0, excluded: 1 });
  } finally {
    await db.prepare('DROP TRIGGER edit_next_title').run();
  }
});

it('rolls back the entire batch on write failure and can retry', async () => {
  await db.batch([add('1', 'Engineer'), add('2', 'Director')]);
  await db.prepare(`CREATE TRIGGER fail_second_write BEFORE UPDATE ON discovered_postings
    WHEN NEW.posting_id='2' BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END`).run();
  try {
    await expect(screenOutstandingPostings(db)).rejects.toThrow(/synthetic failure/);
    expect(await outcomes()).toEqual([{ posting_id: '1', ...pending }, { posting_id: '2', ...pending }]);
  } finally {
    await db.prepare('DROP TRIGGER fail_second_write').run();
  }
  expect(await screenOutstandingPostings(db)).toEqual({ screened: 2, retained: 1, excluded: 1 });
});

it('leaves tracked records and manual decisions intact even for a matching URL', async () => {
  await db.batch([
    add('1', 'Director of Engineering'),
    db.prepare(`INSERT INTO listings(id,company_id,title,apply_url,fit_override,notes)
      VALUES(921,920,'Manual title','https://example.com/1','Strong','Keep notes')`),
    db.prepare("INSERT INTO applications(listing_id,status) VALUES(921,'Interviewing')"),
    db.prepare(`INSERT INTO application_questions(listing_id,field_id,position,question,draft_answer,disposition)
      VALUES(921,'q',0,'Why?','Keep draft','Needs Input')`),
  ]);
  const tracked = async () => (await db.batch(['companies', 'listings', 'applications', 'application_questions']
    .map(table => db.prepare('SELECT * FROM ' + table)))).map(r => r.results);
  const before = await tracked();
  expect(await screenOutstandingPostings(db)).toEqual({ screened: 1, retained: 0, excluded: 1 });
  expect(await tracked()).toEqual(before);
  expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
});
