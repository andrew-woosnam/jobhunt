import { env } from 'cloudflare:workers';
import { applyD1Migrations, createScheduledController } from 'cloudflare:test';
import worker from '../src/index';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { discoverApprovedBoard } from '../src/discovery';
import { retrieveOutstandingForms } from '../src/form-retrieval-d1';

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

it('creates pending work, preserving tracked postings across history and URL variants', async () => {
  await db.batch([
    db.prepare(`INSERT INTO listings(id,company_id,title,apply_url,fit_override) VALUES
      (911,910,'Saved role','https://boards.greenhouse.io/Synthetic/jobs/11/?ref=prior#form','Strong')`),
    db.prepare("INSERT INTO applications(listing_id,status) VALUES (911,'Interviewing')"),
    db.prepare("INSERT INTO application_questions(listing_id,field_id,position,question,draft_answer) VALUES (911,'why',0,'Why?','Keep draft')"),
  ]);
  const request = vi.fn(async () => greenhouse([11,12]));
  expect(await discoverApprovedBoard(db, request)).toMatchObject({ added: 1, duplicates: 1, deferred: 0 });
  expect(request).toHaveBeenCalledWith('https://boards-api.greenhouse.io/v1/boards/synthetic/jobs', expect.objectContaining({redirect: 'error'}));
  expect(await discoverApprovedBoard(db, request)).toMatchObject({ added: 0, duplicates: 2 });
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
});

it('checks the entire board before writing and rotates after a failure', async () => {
  await db.prepare("INSERT INTO discovery_boards VALUES ('greenhouse','zsecond',910,NULL)").run();
  const request = async (url: string) => url.includes('/zsecond/') ? greenhouse([2])
    : Response.json({jobs: [{id: 1, title: 'First'}], meta: {total: 2}});
  await expect(discoverApprovedBoard(db, request)).rejects.toThrow('Incomplete');
  expect(await count()).toBe(0);
  expect(await discoverApprovedBoard(db, request)).toMatchObject({ added: 1 });
});

it('bounds writes per pass and drains outstanding work on repeats', async () => {
  const request = async () => greenhouse(Array.from({length: 16}, (_, i) => i + 1));
  expect(await discoverApprovedBoard(db, request)).toMatchObject({ added: 12, deferred: 4 });
  expect(await discoverApprovedBoard(db, request)).toMatchObject({ added: 4, duplicates: 12, deferred: 0 });
  expect(await discoverApprovedBoard(db, request)).toMatchObject({ added: 0, duplicates: 16 });
});

it('deduplicates overlapping passes at the write boundary', async () => {
  const results = await Promise.all([1,2].map(() => discoverApprovedBoard(db, async () => greenhouse([1,2]))));
  expect(results.reduce((n,r) => n+r.added,0)).toBe(2);
  expect(await count()).toBe(2);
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
  expect(await discoverApprovedBoard(db,request)).toMatchObject({ added: 1, duplicates: 3, deferred: 0 });
  expect(await db.prepare('SELECT posting_id,apply_url FROM discovered_postings').first())
    .toEqual({ posting_id: jobs[3].id, apply_url: jobs[3].applyUrl });
  jobs[3].applyUrl = jobs[3].jobUrl + '/apply';
  expect(await discoverApprovedBoard(db,request)).toMatchObject({ added: 0, duplicates: 4 });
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
  expect(await discoverApprovedBoard(db, request)).toMatchObject({ added: 1, duplicates: 2 });
  expect(await db.prepare('SELECT posting_id,apply_url FROM discovered_postings').first())
    .toEqual({ posting_id: '42', apply_url: link.replace('http:', 'https:') });
  expect(await discoverApprovedBoard(db, request)).toMatchObject({ added: 0, duplicates: 3 });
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
  await expect(discoverApprovedBoard(db, request(true))).rejects.toThrow('exceeds byte limit');
  expect(await count()).toBe(0);
  expect(await discoverApprovedBoard(db, request(false))).toMatchObject({ added: 1 });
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

it('dispatches a scheduled Worker event to discovery on local D1', async () => {
  const network = vi.spyOn(globalThis, 'fetch').mockResolvedValue(greenhouse([42]));
  try {
    await worker.scheduled(createScheduledController(), env);
    expect(network).toHaveBeenCalledTimes(1);
    expect(await count()).toBe(1);
  } finally {
    network.mockRestore();
  }
});

it('deduplicates a published custom Greenhouse link already present in the tracker', async () => {
  const link = 'https://careers.example.org/openings?gh_jid=42';
  await db.prepare("INSERT INTO listings(company_id,title,apply_url) VALUES(910,'Tracked',?)").bind(link).run();
  const board = { jobs: [{id:42,title:'Published',absolute_url:link}], meta:{total:1} };
  expect(await discoverApprovedBoard(db, async () => Response.json(board))).toMatchObject({ added: 0, duplicates: 1 });
});
