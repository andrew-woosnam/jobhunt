import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { bulkDiscovery, remoteQuery } from './bulk-discovery.mjs';
import { SCREENING_VERSION } from '../src/title-screening.ts';

function fixture(t, through = '0011') {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const dir = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(dir).sort()) {
    if (file.endsWith('.sql') && file.slice(0, 4) <= through) db.exec(readFileSync(new URL(file, dir), 'utf8'));
  }
  db.exec(`
    INSERT INTO companies(id,name,approved) VALUES (1,'Example',1),(2,'Rejected',0),(3,'Pending',NULL);
    INSERT INTO discovery_boards VALUES ('greenhouse','example',1,'2026-12-01T00:00:00Z'),
      ('greenhouse','rejected',2,NULL),('ashby','pending',3,NULL);
  `);
  const query = (sql, params = []) => db.prepare(sql).all(...params);
  return { db, query };
}

const green = jobs => Response.json({ jobs, meta: { total: jobs.length } });
const job = id => ({ id, title: id % 2 ? 'Technical Lead' : 'Sales Engineer' });
const count = query => query('SELECT count(*) AS n FROM discovered_postings')[0].n;

test('remote preview uses the configured DB and a single signed-in Wrangler account', async t => {
  const commands = [];
  const query = remoteQuery({}, (...args) => {
    commands.push(args.join(' '));
    return args[0] === 'whoami' ? { accounts: [{ id: 'example' }] } : { token: 'fixture' };
  });
  assert.deepEqual(commands, ['whoami', 'auth token']);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url, auth: init.headers.Authorization, sql: JSON.parse(init.body).sql });
    const results = requests.length === 1 ? [{ columns_present: 3 }] : [];
    return Response.json({ success: true, result: [{ success: true, results }] });
  });
  const preview = await bulkDiscovery(query);
  assert.equal(preview.mode, 'dry-run');
  assert.equal(requests.length, 2);
  for (const { url, auth, sql } of requests) {
    assert.match(url, /\/accounts\/example\/d1\/database\/[^/]+\/query$/);
    assert.equal(auth, 'Bearer fixture');
    assert.match(sql, /^SELECT/);
  }
});

test('ambiguous accounts and missing tokens fail before querying D1', () => {
  assert.throws(() => remoteQuery({}, () => ({ accounts: [{ id: 'a' }, { id: 'b' }] })), /CLOUDFLARE_ACCOUNT_ID/);
  assert.throws(() => remoteQuery({ CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_D1_DATABASE_ID: 'b' },
    () => ({})), /CLOUDFLARE_API_TOKEN/);
});

test('explicit credentials bypass Wrangler and HTTP diagnostics omit response contents', async t => {
  const query = remoteQuery({ CLOUDFLARE_ACCOUNT_ID: 'example', CLOUDFLARE_D1_DATABASE_ID: 'db',
    CLOUDFLARE_API_TOKEN: 'fixture' }, () => assert.fail('unexpected Wrangler lookup'));
  t.mock.method(globalThis, 'fetch', async () => new Response('sensitive text', { status: 403 }));
  await assert.rejects(bulkDiscovery(query), error =>
    /403.*D1 permissions/.test(error.message) && !/fixture|sensitive/.test(error.message));
});

test('dry-run matches inserts across adapters, tracked URLs, approvals and existing decisions', async t => {
  const { db, query } = fixture(t);
  const ash = n => 'https://jobs.ashbyhq.com/other/12345678-1234-1234-1234-123456789ab' + n;
  const http = 'http://www.circleci.com/careers/jobs/42/?gh_jid=42';
  db.exec(`
    INSERT INTO discovery_boards VALUES ('ashby','other',1,NULL),('greenhouse','circleci',1,NULL);
    INSERT INTO listings(id,company_id,title,apply_url,fit_override,assessed_fit,dismissed_on) VALUES
      (1,1,'Manual','https://boards.greenhouse.io/Example/jobs/1/?source=tracker','Strong','Stretch',NULL),
      (2,1,'Closed','https://example.com/custom?id=2',NULL,NULL,'2026-12-01'),
      (3,1,'Known','${ash(1)}/application?src=tracker',NULL,NULL,NULL),
      (4,1,'Known','${ash(2)}/apply',NULL,NULL,NULL),
      (5,1,'Known','${http}',NULL,NULL,NULL);
    INSERT INTO applications(listing_id,status) VALUES (1,'Interviewing');
    INSERT INTO application_questions(listing_id,field_id,position,question,draft_answer) VALUES (1,'q',0,'Why?','Keep');
    INSERT INTO discovered_postings(provider,board_token,posting_id,company_id,title,apply_url,discovered_at,
      screening_decision,exclusion_reason,screening_version) VALUES
      ('greenhouse','EXAMPLE','3',1,'Old','https://example.com/3','2026-12-01T00:00:00Z','exclude','management',1),
      ('greenhouse','example','4',1,'Pending','https://example.com/4','2026-12-01T00:00:00Z',NULL,NULL,NULL);
  `);
  const before = () => ['companies','discovery_boards','listings','applications','application_questions']
    .map(table => query('SELECT * FROM ' + table)).concat([query("SELECT * FROM discovered_postings WHERE posting_id IN ('3','4')")]);
  const saved = before();
  const calls = [];
  const request = async url => {
    calls.push(url);
    if (url.endsWith('/other')) return Response.json({ apiVersion: '1', jobs: [1,2,3,4].map(n => ({
      title: 'Engineering Manager', isListed: n !== 4, jobUrl: ash(n), applyUrl: ash(n) + '/application',
    })) });
    if (url.endsWith('/circleci/jobs')) return green([{ ...job(42), absolute_url: http }]);
    if (!url.endsWith('/example/jobs')) throw new Error('Unexpected board');
    return green([job(1), { ...job(2), absolute_url: 'https://example.com/custom?id=2' }, job(3), job(4),
      { ...job(5), title: "Engineer, O'Brien's Tools; --", location: { name: '東京' } }, job(6)]);
  };
  db.exec('PRAGMA query_only=ON');
  const dry = await bulkDiscovery(query, { request });
  assert.deepEqual(dry, { mode: 'dry-run', schemaReady: true, screeningVersion: SCREENING_VERSION,
    boards: 3, additions: 3, duplicates: 7, exclusions: 2, retained: 1, failedBoards: [] });
  assert.equal(count(query), 2);
  assert.equal(calls.length, 3);
  assert.equal(new Set(calls).size, 3);
  db.exec('PRAGMA query_only=OFF');
  assert.deepEqual(await bulkDiscovery(query, { request, apply: true }), { ...dry, mode: 'apply' });
  const rows = query(`SELECT title,location,screening_decision,exclusion_reason,screening_version,discovered_at
    FROM discovered_postings WHERE posting_id NOT IN ('3','4') ORDER BY provider, posting_id`);
  assert.deepEqual(rows.map(r => [r.screening_decision, r.exclusion_reason]),
    [['exclude','management'], ['retain',null], ['exclude','sales_engineering']]);
  assert.equal(rows[1].title, "Engineer, O'Brien's Tools; --");
  assert.equal(rows[1].location, '東京');
  assert.ok(rows.every(r => r.screening_version === SCREENING_VERSION && r.discovered_at.endsWith('Z')));
  const repeat = await bulkDiscovery(query, { request, apply: true });
  assert.deepEqual(repeat, { ...dry, mode: 'apply', additions: 0, duplicates: 10, exclusions: 0, retained: 0 });
  assert.equal(calls.length, 9);
  assert.deepEqual(before(), saved);
  assert.deepEqual(query('PRAGMA foreign_key_check'), []);
});

test('bounds writes, reports partial progress and safely resumes without fetching per batch', async t => {
  const { db, query } = fixture(t);
  const jobs = Array.from({ length: 122 }, (_, i) => ({ ...job(i + 1), location: { name: i >= 100 ? 'x'.repeat(16000) : 'Here' } }));
  let calls = 0;
  const request = async () => { calls++; return green(jobs); };
  const sizes = [];
  const run = () => bulkDiscovery((sql, params) => {
    if (sql.includes('INSERT INTO')) {
      sizes.push(JSON.parse(params[3]).length);
      assert.ok(Buffer.byteLength(params[3]) <= 256 * 1024);
    }
    return query(sql, params);
  }, { apply: true, request });
  db.exec(`CREATE TRIGGER interrupt BEFORE INSERT ON discovered_postings WHEN NEW.posting_id='75'
    BEGIN SELECT RAISE(ABORT,'simulated failure'); END;`);
  const partial = await run();
  assert.equal(partial.failedBoards[0].confirmedAdditions, 50);
  assert.equal(count(query), 50);
  db.exec('DROP TRIGGER interrupt');
  const retry = await run();
  assert.equal(retry.duplicates, 50);
  assert.equal(retry.additions, 72);
  assert.deepEqual(retry.failedBoards, []);
  assert.equal(count(query), 122);
  assert.equal(calls, 2);
  assert.ok(sizes.every(n => n <= 50));
  assert.equal(sizes.length, 5);
});

test('isolates incomplete boards and transport failures in dry-run and apply', async t => {
  const { db, query } = fixture(t);
  db.exec("INSERT INTO discovery_boards VALUES ('greenhouse','broken',1,NULL),('ashby','offline',1,NULL)");
  const request = async url => {
    if (url.endsWith('/offline')) throw new Error('private diagnostic');
    if (url.endsWith('/broken/jobs')) return Response.json({ jobs: [job(1)], meta: { total: 2 } });
    return green([job(2)]);
  };
  for (const apply of [false, true]) {
    const result = await bulkDiscovery(query, { request, apply });
    assert.equal(result.additions, 1);
    assert.deepEqual(result.failedBoards.map(b => b.board), ['offline','broken']);
    assert.ok(!JSON.stringify(result).includes('private diagnostic'));
    assert.equal(count(query), Number(apply));
  }
});

test('rechecks approval and duplicate identities at insertion', async t => {
  const { db, query } = fixture(t);
  const options = { request: async () => green([job(1),job(2)]), apply: true };
  const revoked = await bulkDiscovery((sql, params) => {
    if (sql.includes('INSERT INTO')) db.exec('UPDATE companies SET approved=0 WHERE id=1');
    return query(sql, params);
  }, options);
  assert.equal(revoked.failedBoards.length, 1);
  assert.equal(revoked.duplicates, 0);
  assert.equal(count(query), 0);
  db.exec('UPDATE companies SET approved=1 WHERE id=1');
  const raced = await bulkDiscovery((sql, params) => {
    if (sql.includes('INSERT INTO')) db.exec(`INSERT INTO discovered_postings
      (provider,board_token,posting_id,company_id,title,apply_url,discovered_at)
      VALUES ('greenhouse','example','2',1,'Keep','https://example.com/2','2026-12-01T00:00:00Z')`);
    return query(sql, params);
  }, options);
  assert.equal(raced.duplicates, 1);
  assert.equal(raced.retained, 1);
  assert.equal(raced.exclusions, 0);
  assert.equal(query("SELECT title FROM discovered_postings WHERE posting_id='2'")[0].title, 'Keep');
});

test('permits a 0010 preview but refuses to write before 0011', async t => {
  const { query } = fixture(t, '0010');
  const request = async () => green([job(1)]);
  assert.equal((await bulkDiscovery(query, { request })).schemaReady, false);
  await assert.rejects(bulkDiscovery(query, { apply: true, request }), /0011/);
  assert.equal(count(query), 0);
});
