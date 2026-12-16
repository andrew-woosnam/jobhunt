import { env } from 'cloudflare:workers';
import { applyD1Migrations, createScheduledController } from 'cloudflare:test';
import worker from '../src/index';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { discoverApprovedBoard } from '../src/discovery';
import { retrieveOutstandingForms } from '../src/form-retrieval-d1';
import { SCREENING_VERSION } from '../src/title-screening-d1';

const db = env.DB;
beforeAll(async () => applyD1Migrations(db, (env as Env & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}).TEST_MIGRATIONS));
beforeEach(async () => {
  await db.batch([
    db.prepare("INSERT INTO companies(id,name,approved) VALUES (910,'Synthetic Board',1)"),
    db.prepare("INSERT INTO discovery_boards(provider,board_token,company_id) VALUES ('greenhouse','synthetic',910)"),
  ]);
});
afterEach(async () => {
  await db.batch([
    db.prepare('DELETE FROM discovered_postings WHERE company_id=910'),
    db.prepare('DELETE FROM discovery_boards WHERE company_id=910'),
    db.prepare('DELETE FROM applications WHERE listing_id=911'),
    db.prepare('DELETE FROM application_questions WHERE listing_id=911'),
    db.prepare('DELETE FROM listings WHERE company_id=910'),
    db.prepare('DELETE FROM companies WHERE id=910'),
  ]);
});

const greenhouse = (ids: number[]) => Response.json({
  jobs: ids.map(id => ({ id, title: 'Role ' + id, location: { name: 'Remote' } })),
  meta: { total: ids.length },
});
const count = () => db.prepare('SELECT count(*) AS n FROM discovered_postings').first('n');
const time = (hour: number, minute = 0) => Date.UTC(2026, 11, 15, hour, minute);
const at = (hour: number, minute = 0) => () => time(hour, minute);
const iso = (hour: number, minute = 0) => new Date(time(hour, minute)).toISOString();
const state = () => db.prepare("SELECT * FROM discovery_boards WHERE board_token='synthetic'").first();
const addSecond = () => db.prepare(`INSERT INTO discovery_boards(provider,board_token,company_id)
  VALUES ('greenhouse','zsecond',910)`).run();

it('schedules an empty board from completion, leaves idle state alone and accepts new registrations immediately', async () => {
  const request = vi.fn(async () => greenhouse([]));
  const clock = vi.fn().mockReturnValueOnce(time(0)).mockReturnValue(time(0, 1));
  expect(await discoverApprovedBoard(db, request, clock)).toMatchObject({ status: 'ok', added: 0, deferred: 0 });
  const saved = await state();
  expect(saved).toMatchObject({
    last_attempt_at: iso(0), last_success_at: iso(0, 1), next_check_at: iso(48, 1),
    last_result: 'success', attempt_token: null,
  });
  expect(await discoverApprovedBoard(db, request, at(1))).toMatchObject({ status: 'idle', boardsChecked: 0 });
  expect(await state()).toEqual(saved);
  expect(request).toHaveBeenCalledTimes(1);
  await addSecond();
  await discoverApprovedBoard(db, request, at(2));
  expect(request).toHaveBeenLastCalledWith(expect.stringContaining('/zsecond/'), expect.anything());
  expect(await discoverApprovedBoard(db, request, at(48))).toMatchObject({ status: 'idle' });
  expect(await discoverApprovedBoard(db, request, at(48, 1))).toMatchObject({ status: 'ok' });
  expect(await state()).toMatchObject({ last_success_at: iso(48, 1), next_check_at: iso(96, 1) });
  expect(request).toHaveBeenCalledTimes(3);
});

it('creates pending work, preserving tracked postings across history and URL variants', async () => {
  await db.batch([
    db.prepare(`INSERT INTO listings(id,company_id,title,apply_url,fit_override) VALUES
      (911,910,'Saved role','https://boards.greenhouse.io/Synthetic/jobs/11/?ref=prior#form','Strong')`),
    db.prepare("INSERT INTO applications(listing_id,status) VALUES (911,'Interviewing')"),
    db.prepare("INSERT INTO application_questions(listing_id,field_id,position,question,draft_answer) VALUES (911,'why',0,'Why?','Keep draft')"),
  ]);
  const request = vi.fn(async () => greenhouse([11,12]));
  expect(await discoverApprovedBoard(db, request, at(0))).toMatchObject({ added: 1, duplicates: 1, deferred: 0 });
  expect(request).toHaveBeenCalledWith('https://boards-api.greenhouse.io/v1/boards/synthetic/jobs', expect.objectContaining({redirect: 'error'}));
  expect(await discoverApprovedBoard(db, request, at(48))).toMatchObject({ added: 0, duplicates: 2 });
  expect(await state()).toMatchObject({ last_success_at: iso(48), next_check_at: iso(96) });
  expect(await db.prepare('SELECT posting_id,title,location,apply_url FROM discovered_postings').first()).toEqual({
    posting_id: '12', title: 'Role 12', location: 'Remote', apply_url: 'https://job-boards.greenhouse.io/synthetic/jobs/12',
  });
  expect(await retrieveOutstandingForms(db, {request: async () => {throw Error('Unexpected form request');}})).toEqual([]);
  expect(await db.prepare('SELECT fit_override,status,draft_answer FROM listings l JOIN applications a ON a.listing_id=l.id JOIN application_questions q ON q.listing_id=l.id').first())
    .toEqual({fit_override: 'Strong', status: 'Interviewing', draft_answer: 'Keep draft'});
});

it.each([0, null])('skips an employer with approval %s before fetching and at persistence', async approved => {
  await db.prepare('UPDATE companies SET approved=? WHERE id=910').bind(approved).run();
  const skipped = vi.fn(async () => greenhouse([1]));
  expect(await discoverApprovedBoard(db, skipped)).toMatchObject({ status: 'idle' });
  expect(skipped).not.toHaveBeenCalled();
  await db.prepare('UPDATE companies SET approved=1 WHERE id=910').run();
  expect(await discoverApprovedBoard(db, async () => {
    await db.prepare('UPDATE companies SET approved=? WHERE id=910').bind(approved).run();
    return greenhouse([1]);
  })).toMatchObject({ status: 'ineligible', added: 0 });
  expect(await count()).toBe(0);
  expect(await state()).toMatchObject({ last_success_at: null, last_result: null });
});

it('checks the entire board before writing and rotates after a failure', async () => {
  await addSecond();
  const request = async (url: string) => url.includes('/zsecond/') ? greenhouse([2])
    : Response.json({jobs: [{id: 1, title: 'First'}], meta: {total: 2}});
  await expect(discoverApprovedBoard(db, request)).rejects.toThrow('Incomplete');
  expect(await count()).toBe(0);
  expect(await discoverApprovedBoard(db, request)).toMatchObject({ added: 1 });
});

it.each([
  [404, 'not_found'], [429, 'rate_limit'], [503, 'request'], [504, 'timeout'], [200, 'invalid_response'],
] as const)('records only the failure classification for HTTP %s, then clears it on deferral', async (status, code) => {
  await expect(discoverApprovedBoard(db, async () => new Response('private content', { status }), at(0))).rejects.toThrow();
  expect(await state()).toMatchObject({ last_result: 'failed', last_error_code: code, next_check_at: iso(6) });
  expect(JSON.stringify(await state())).not.toContain('private content');
  await discoverApprovedBoard(db, async () => greenhouse(Array.from({ length: 13 }, (_, i) => i + 1)), at(6));
  expect(await state()).toMatchObject({ last_result: 'deferred', last_error_code: null, next_check_at: iso(8) });
});

it('does not save a failure after approval is revoked mid-request', async () => {
  await expect(discoverApprovedBoard(db, async () => {
    await db.prepare('UPDATE companies SET approved=0 WHERE id=910').run();
    return new Response('', { status: 429 });
  }, at(0))).rejects.toThrow('429');
  expect(await state()).toMatchObject({ last_result: null, last_error_code: null, attempt_token: expect.any(String) });
  expect(await discoverApprovedBoard(db, async () => greenhouse([]), at(7))).toMatchObject({ status: 'idle' });
});

it('leaves only an unfinished claim if the failure cannot be saved', async () => {
  await db.prepare(`CREATE TRIGGER fail_outcome BEFORE UPDATE OF last_result ON discovery_boards
    BEGIN SELECT RAISE(ABORT, 'failure unavailable'); END`).run();
  try {
    await expect(discoverApprovedBoard(db, async () => new Response('', { status: 404 }), at(0))).rejects.toThrow('failure unavailable');
    expect(await state()).toMatchObject({ attempt_token: expect.any(String), next_check_at: iso(0, 15),
      last_result: null, last_error_code: null });
  } finally {
    await db.prepare('DROP TRIGGER fail_outcome').run();
  }
});

it('preserves the last success on failure and clears the failure on a successful six-hour retry', async () => {
  const request = vi.fn(async () => greenhouse([]));
  await discoverApprovedBoard(db, request, at(0));
  await expect(discoverApprovedBoard(db, async () => { throw Error('offline'); }, at(48))).rejects.toThrow('offline');
  expect(await state()).toMatchObject({
    last_success_at: iso(0), last_attempt_at: iso(48), next_check_at: iso(54), last_result: 'failed', last_error_code: 'request', attempt_token: null,
  });
  expect(await discoverApprovedBoard(db, request, at(53, 59))).toMatchObject({ status: 'idle' });
  expect(request).toHaveBeenCalledTimes(1);
  await discoverApprovedBoard(db, request, at(54));
  expect(await state()).toMatchObject({ last_result: 'success', last_error_code: null, last_success_at: iso(54), next_check_at: iso(102) });
});

it('retries deferred ingestion in two hours and completes even when the last pass fills the limit', async () => {
  await discoverApprovedBoard(db, async () => greenhouse([]), at(0));
  const request = vi.fn(async () => greenhouse(Array.from({length: 24}, (_, i) => i + 1)));
  expect(await discoverApprovedBoard(db, request, at(48))).toMatchObject({ status: 'deferred', added: 12, deferred: 12 });
  expect(await state()).toMatchObject({ last_success_at: iso(0), last_result: 'deferred', next_check_at: iso(50), attempt_token: null });
  expect(await discoverApprovedBoard(db, request, at(49, 59))).toMatchObject({ status: 'idle' });
  expect(request).toHaveBeenCalledTimes(1);
  expect(await discoverApprovedBoard(db, request, at(50))).toMatchObject({ added: 12, duplicates: 12, deferred: 0 });
  expect(await state()).toMatchObject({ last_success_at: iso(50), last_result: 'success', next_check_at: iso(98) });
  expect(await discoverApprovedBoard(db, request, at(98))).toMatchObject({ added: 0, duplicates: 24 });
});

it.each(['failed', 'deferred'])('checks the oldest due board ahead of a %s retry even when both are due', async outcome => {
  await addSecond();
  await db.prepare("UPDATE discovery_boards SET last_attempt_at=?, next_check_at=? WHERE board_token='zsecond'")
    .bind(iso(-47), iso(1)).run();
  const first = discoverApprovedBoard(db, async () => outcome === 'failed'
    ? new Response('', {status: 503}) : greenhouse(Array.from({length: 13}, (_, i) => i + 1)), at(0));
  if (outcome === 'failed') await expect(first).rejects.toThrow('503');
  else expect(await first).toMatchObject({ deferred: 1 });
  const request = vi.fn(async () => greenhouse([]));
  await discoverApprovedBoard(db, request, at(7));
  expect(request).toHaveBeenLastCalledWith(expect.stringContaining('/zsecond/'), expect.anything());
  await discoverApprovedBoard(db, request, at(8));
  expect(request).toHaveBeenLastCalledWith(expect.stringContaining('/synthetic/'), expect.anything());
});

it('claims a due board only once across overlapping passes', async () => {
  const request = vi.fn(async () => greenhouse([1,2]));
  const results = await Promise.all([1,2].map(() => discoverApprovedBoard(db, request, at(0))));
  expect(request).toHaveBeenCalledTimes(1);
  expect(results.map(r => r.status).sort()).toEqual(['idle','ok']);
  expect(await count()).toBe(2);
});

it.each(['success','failure'])('recovers an interrupted claim and fences its late %s', async outcome => {
  const stale = discoverApprovedBoard(db, async () => {
    const request = vi.fn(async () => greenhouse([2]));
    expect(await state()).toMatchObject({ last_success_at: null, next_check_at: iso(0, 15), attempt_token: expect.any(String) });
    expect(await discoverApprovedBoard(db, request, at(0, 14))).toMatchObject({ status: 'idle' });
    expect(await discoverApprovedBoard(db, request, at(0, 15))).toMatchObject({ added: 1 });
    expect(request).toHaveBeenCalledTimes(1);
    if (outcome === 'failure') throw Error('late failure');
    return greenhouse([1,2]);
  }, at(0));
  if (outcome === 'failure') await expect(stale).rejects.toThrow('late failure');
  else expect(await stale).toMatchObject({ status: 'ineligible', added: 0 });
  expect(await state()).toMatchObject({
    last_result: 'success', last_error_code: null, last_success_at: iso(0, 15), next_check_at: iso(48, 15), attempt_token: null,
  });
  expect((await db.prepare('SELECT posting_id FROM discovered_postings').all()).results).toEqual([{ posting_id: '2' }]);
});

it('rolls back inserts if recording success fails and retries the failed batch', async () => {
  const request = async () => greenhouse([42]);
  await db.prepare(`CREATE TRIGGER fail_refresh BEFORE UPDATE OF last_success_at ON discovery_boards
    BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END`).run();
  try {
    await expect(discoverApprovedBoard(db, request, at(0))).rejects.toThrow('synthetic failure');
    expect(await count()).toBe(0);
    expect(await state()).toMatchObject({ last_success_at: null, next_check_at: iso(6), last_result: 'failed', last_error_code: 'database' });
  } finally {
    await db.prepare('DROP TRIGGER fail_refresh').run();
  }
  expect(await discoverApprovedBoard(db, request, at(6))).toMatchObject({ added: 1 });
});

it('keeps the committed success if the batch response is lost', async () => {
  const batch = db.batch.bind(db);
  const response = vi.spyOn(db, 'batch').mockImplementationOnce(async statements => {
    await batch(statements);
    throw Error('lost response');
  });
  try {
    await expect(discoverApprovedBoard(db, async () => greenhouse([42]), at(0))).rejects.toThrow('lost response');
    expect(await state()).toMatchObject({ last_success_at: iso(0), next_check_at: iso(48), last_result: 'success', last_error_code: null });
    expect(await count()).toBe(1);
  } finally {
    response.mockRestore();
  }
});

it('deduplicates Ashby detail, apply and application paths and keeps the published application link', async () => {
  await db.prepare("UPDATE discovery_boards SET provider='ashby' WHERE board_token='synthetic'").run();
  const jobs = [1,2,3,4,5].map(n => {
    const id = '00000000-0000-0000-0000-00000000000' + n;
    const jobUrl = 'https://jobs.ashbyhq.com/Synthetic/' + id;
    return {id, title: 'Role ' + n, isListed: n !== 5, jobUrl, applyUrl: jobUrl + '/application?source=board'};
  });
  await db.batch(['/apply/?source=old', '/application/#form', ''].map((suffix, i) =>
    db.prepare("INSERT INTO listings(company_id,title,apply_url,closed_on) VALUES(910,'History',?,'2026-11-01')")
      .bind(jobs[i].jobUrl + suffix)));
  const request = async () => Response.json({ apiVersion: '1', jobs });
  expect(await discoverApprovedBoard(db,request,at(0))).toMatchObject({ added: 1, duplicates: 3, deferred: 0 });
  expect(await db.prepare('SELECT posting_id,apply_url FROM discovered_postings').first())
    .toEqual({ posting_id: jobs[3].id, apply_url: jobs[3].applyUrl });
  jobs[3].applyUrl = jobs[3].jobUrl + '/apply';
  expect(await discoverApprovedBoard(db,request,at(48))).toMatchObject({ added: 0, duplicates: 4 });
});

const ashbyId = '12345678-1234-1234-1234-123456789abc';
const detail = 'https://jobs.ashbyhq.com/synthetic/' + ashbyId;
it.each([
  { applyUrl: detail.replace('synthetic', 'other') + '/application' },
  { applyUrl: detail.replace('abc', 'def') + '/application' },
  { applyUrl: detail.replace('https:', 'http:') + '/application' },
  { applyUrl: detail.replace('ashbyhq.com', 'ashbyhq.com.example.org') + '/application' },
  { applyUrl: detail + '/application/extra' },
  { id: ashbyId.replace('abc', 'def') },
])('rejects inconsistent or unsafe Ashby identity %j', async change => {
  await db.prepare("UPDATE discovery_boards SET provider='ashby'").run();
  const job = {title: 'Role', isListed: true, jobUrl: detail, applyUrl: detail + '/application', ...change};
  await expect(discoverApprovedBoard(db, async () => Response.json({ apiVersion: '1', jobs: [job] }))).rejects.toThrow();
  expect(await count()).toBe(0);
});

it.each([
  ['circleci', 'http://www.circleci.com/careers/jobs/42/?gh_jid=42'],
  ['squarespace', 'http://www.squarespace.com/about/careers?gh_jid=42'],
])('upgrades verified %s links and matches previously tracked links under both schemes', async (token, link) => {
  await db.prepare('UPDATE discovery_boards SET board_token=?').bind(token).run();
  const jobs = [42,43,44].map(id => ({id, title:'Role', absolute_url:link.replaceAll('42', String(id))}));
  await db.prepare("INSERT INTO listings(company_id,title,apply_url) VALUES(910,'Old',?),(910,'Secure',?)")
    .bind(jobs[1].absolute_url, jobs[2].absolute_url.replace('http:', 'https:')).run();
  const request = async () => Response.json({ jobs, meta: { total: 3 } });
  expect(await discoverApprovedBoard(db, request, at(0))).toMatchObject({ added: 1, duplicates: 2 });
  expect(await db.prepare('SELECT posting_id,apply_url FROM discovered_postings').first())
    .toEqual({ posting_id: '42', apply_url: link.replace('http:', 'https:') });
  expect(await discoverApprovedBoard(db, request, at(48))).toMatchObject({ added: 0, duplicates: 3 });
});

it('preserves a Greenhouse link with repeated matching posting IDs', async () => {
  const link = 'https://careers.example.org/jobs/?gh_jid=42&gh_jid=42';
  const jobs = [{ id: 42, title: 'Role', absolute_url: link }];
  const request = async () => Response.json({ jobs, meta: { total: 1 } });
  expect(await discoverApprovedBoard(db, request)).toMatchObject({ added: 1 });
  expect(await db.prepare('SELECT posting_id,apply_url FROM discovered_postings').first())
    .toEqual({ posting_id: '42', apply_url: link });
});

it.each([
  'http://www.circleci.com/careers/jobs/43/?gh_jid=42',
  'http://www.circleci.com/careers/jobs/42/?gh_jid=43',
  'http://www.squarespace.com/about/careers?gh_jid=42',
  'http://careers.example.org/?gh_jid=42',
  'https://careers.example.org/?gh_jid=42&gh_jid=43',
  'https://careers.example.org/?gh_jid=43&gh_jid=43',
  'https://user@careers.example.org/?gh_jid=42',
  'https://job-boards.greenhouse.io/circleci/jobs/43',
])('rejects unsafe or conflicting Greenhouse links %s', async absolute_url => {
  await db.prepare("UPDATE discovery_boards SET board_token='circleci'").run();
  const jobs = [{id: 42, title: 'Role', absolute_url}];
  await expect(discoverApprovedBoard(db, async () => Response.json({ jobs, meta: { total: 1 } }))).rejects.toThrow();
  expect(await count()).toBe(0);
});

it('accepts a complete 2 MiB snapshot and rejects one extra streamed byte before inserting', async () => {
  const payload = { jobs: [{id: 1, title: 'Role', metadata: ''}], meta: {total: 1} };
  payload.jobs[0].metadata = 'x'.repeat(2 * 1024 * 1024 - JSON.stringify(payload).length);
  const body = new TextEncoder().encode(JSON.stringify(payload));
  const request = (extra: boolean) => async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(body);
      if (extra) controller.enqueue(Uint8Array.of(32));
      controller.close();
    },
  }), { headers: { 'Content-Length': '100' } });
  await expect(discoverApprovedBoard(db, request(true), at(0))).rejects.toThrow('exceeds byte limit');
  expect(await state()).toMatchObject({ last_error_code: 'limit' });
  expect(await count()).toBe(0);
  expect(await discoverApprovedBoard(db, request(false), at(6))).toMatchObject({ added: 1 });
});

it('checks the UTF-8 size of the normalized D1 binding independently of the raw response', async () => {
  const jobs = [{id: 1, title: 'é'.repeat(1_000_000)}];
  await expect(discoverApprovedBoard(db, async () => Response.json({ jobs, meta: {total: 1} })))
    .rejects.toThrow('Normalized board exceeds D1 byte limit');
  expect(await count()).toBe(0);
});

it.each([
  () => Response.json({ jobs: [{id:1,title:'A'},{id:1,title:'B'}], meta: { total: 2 } }),
  () => Response.json({ jobs: [{id:1,title:'A',absolute_url:'https://boards.greenhouse.io/other/jobs/1'}], meta: { total: 1 } }),
  () => Response.json({ jobs: [{id:1,title:'A',metadata:'x'.repeat(600_000)}], meta: {total:2} }),
  () => Response.json({ jobs: [{id:1,title:'A'}], meta: {total:1}, nextPage:'more' }),
  () => greenhouse(Array.from({ length: 501 }, (_, i) => i + 1)),
  () => new Response('{"jobs":['),
  () => new Response('',{status:429}),
])('rejects an untrustworthy board without persisting any candidate', async response => {
  await expect(discoverApprovedBoard(db, async () => response())).rejects.toThrow();
  expect(await count()).toBe(0);
});

describe('scheduled Worker dispatch', () => {
  const run = (cron: string) => worker.scheduled(createScheduledController({ cron }), env);
  const discover = () => run('26 * * * *');
  const screen = () => run('56 * * * *');
  const pending = (id: number) => db.prepare(`INSERT INTO discovered_postings
    (provider,board_token,posting_id,company_id,title,apply_url,discovered_at)
    VALUES ('greenhouse','synthetic',?,910,?,?,'2026-12-15T00:00:00Z')`)
    .bind(String(id), id === 1 ? 'Engineering Manager' : 'Software Engineer', 'https://example.org/' + id);
  const decisions = async () => (await db.prepare(`SELECT posting_id, screening_decision, screening_version
    FROM discovered_postings ORDER BY posting_id`).all()).results;

  const info = vi.fn();
  const error = vi.fn();
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => greenhouse([42]));
    vi.spyOn(console, 'info').mockImplementation(info.mockClear());
    vi.spyOn(console, 'error').mockImplementation(error.mockClear());
  });
  afterEach(() => vi.restoreAllMocks());

  it('discovers pending postings without screening and reports idle when no board is due', async () => {
    await discover();
    expect(info).toHaveBeenCalledWith('ATS discovery', expect.objectContaining({ status: 'ok', added: 1 }));
    await discover();
    expect(info).toHaveBeenLastCalledWith('ATS discovery', expect.objectContaining({ status: 'idle' }));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await decisions()).toEqual([{ posting_id: '42', screening_decision: null, screening_version: null }]);
  });

  it('screens at most 12 pending titles per event, skips completed work and leaves a due board alone', async () => {
    const board = await state();
    await db.batch(Array.from({ length: 13 }, (_, i) => pending(i + 1)));
    await screen();
    expect(info).toHaveBeenCalledWith('Title screening', { status: 'ok', screened: 12, retained: 11, excluded: 1 });
    expect((await decisions()).filter(row => row.screening_version === SCREENING_VERSION)).toHaveLength(12);
    await screen();
    expect(info).toHaveBeenLastCalledWith('Title screening', { status: 'ok', screened: 1, retained: 1, excluded: 0 });
    const saved = await decisions();
    expect(saved[0]).toEqual({ posting_id: '1', screening_decision: 'exclude', screening_version: SCREENING_VERSION });
    await screen();
    expect(info).toHaveBeenLastCalledWith('Title screening', { status: 'idle', screened: 0, retained: 0, excluded: 0 });
    expect(await decisions()).toEqual(saved);
    expect(await state()).toEqual(board);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports an empty inbox without starting discovery', async () => {
    await screen();
    expect(info).toHaveBeenCalledWith('Title screening', expect.objectContaining({ status: 'idle' }));
    expect(fetch).not.toHaveBeenCalled();
    expect(await count()).toBe(0);
  });

  it('propagates a discovery failure while previously pending titles remain independently screenable', async () => {
    await pending(1).run();
    vi.mocked(fetch).mockRejectedValueOnce(new Error('synthetic outage'));
    await expect(discover()).rejects.toThrow(/Discovery failed/);
    expect(error).toHaveBeenCalledWith('ATS discovery', { status: 'failed' });
    expect((await decisions())[0].screening_version).toBeNull();
    const failed = await state();
    expect(failed).toMatchObject({ last_result: 'failed' });
    await screen();
    expect((await decisions())[0].screening_version).toBe(SCREENING_VERSION);
    expect(await state()).toEqual(failed);
  });

  it('propagates a screening failure without blocking discovery or losing pending work', async () => {
    await pending(1).run();
    await db.prepare(`CREATE TRIGGER fail_screening BEFORE UPDATE OF screening_version ON discovered_postings
      BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END`).run();
    try {
      await expect(screen()).rejects.toThrow(/synthetic failure/);
      expect(error).toHaveBeenCalledWith('Title screening', { status: 'failed' });
      expect(fetch).not.toHaveBeenCalled();
      await discover();
      expect((await decisions()).map(row => row.screening_version)).toEqual([null, null]);
    } finally {
      await db.prepare('DROP TRIGGER fail_screening').run();
    }
    await screen();
    expect(info).toHaveBeenLastCalledWith('Title screening', { status: 'ok', screened: 2, retained: 1, excluded: 1 });
  });

  it('rejects an unknown expression without running either processor', async () => {
    await pending(1).run();
    await expect(run('0 * * * *')).rejects.toThrow(/Unexpected Cron/);
    expect(fetch).not.toHaveBeenCalled();
    expect((await decisions())[0].screening_version).toBeNull();
  });
});

it('deduplicates a published custom Greenhouse link already present in the tracker', async () => {
  const link = 'https://careers.example.org/openings?gh_jid=42';
  await db.prepare("INSERT INTO listings(company_id,title,apply_url) VALUES(910,'Tracked',?)").bind(link).run();
  const board = { jobs: [{id:42,title:'Published',absolute_url:link}], meta:{total:1} };
  expect(await discoverApprovedBoard(db, async () => Response.json(board))).toMatchObject({ added: 0, duplicates: 1 });
});
