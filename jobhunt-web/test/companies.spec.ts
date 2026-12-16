import { env, exports } from 'cloudflare:workers';
import { applyD1Migrations } from 'cloudflare:test';
import { beforeAll, expect, it } from 'vitest';
import { monitoring } from '../src/companies';
import { SCREENING_VERSION } from '../src/title-screening';

const now = Date.parse('2026-12-16T18:30:00Z');
const hour = 3600000;
const at = (hours: number) => new Date(now + hours * hour).toISOString();
const recent = {
  provider: 'ashby', board_token: 'example', company_id: 1, last_attempt_at: at(-2), last_success_at: at(-2),
  next_check_at: at(46), last_result: 'success' as const, claimed: 0, last_error_code: null,
};
const first = { ...recent, last_success_at: null, next_check_at: null, last_attempt_at: null, last_result: null };
const failed = { ...recent, last_result: 'failed' as const, next_check_at: at(4) };
const active = { ...failed, claimed: 1, next_check_at: at(0.2) };
const stale = { ...recent, last_success_at: at(-48), next_check_at: at(0) };

it('requires both explicit approval and enrollment', () => {
  expect(monitoring(1, [], now).status).toBe('missing');
  expect(monitoring(null, [failed], now).status).toBe('unreviewed');
  expect(monitoring(0, [failed], now)).toMatchObject({ status: 'excluded', boards: [{ state: 'disabled' }] });
});

it.each([
  [recent, 'current', 'recent'],
  [{ ...stale, last_success_at: at(-47.999) }, 'current', 'recent'],
  [stale, 'attention', 'due'],
  [{ ...stale, last_success_at: at(-85) }, 'attention', 'due'],
  [first, 'attention', 'waiting'],
  [{ ...first, last_attempt_at: at(-1) }, 'attention', 'waiting'],
  [failed, 'attention', 'failed'],
  [{ ...recent, last_result: 'deferred' as const }, 'attention', 'deferred'],
  [active, 'current', 'active'],
  [{ ...active, last_success_at: null }, 'attention', 'refreshing'],
  [{ ...active, last_success_at: at(-48) }, 'attention', 'refreshing'],
  [{ ...active, next_check_at: at(0) }, 'attention', 'interrupted'],
] as const)('aggregates mixed boards with %s as %s / %s', (board, status, state) => {
  const result = monitoring(1, [recent, board], now);
  expect(result.status).toBe(status);
  expect(result.boards[0].state).toBe(state);
  expect(result.lastSuccess).toBe(board.last_success_at ? Math.min(Date.parse(board.last_success_at), Date.parse(recent.last_success_at)) : null);
});

it('surfaces a failure even if a different board is unrefreshed', () => {
  const result = monitoring(1, [first, stale, active, failed], now);
  expect(result.boards[0].state).toBe('failed');
  expect(result.lastSuccess).toBeNull();
});

const db = env.DB;
beforeAll(async () => applyD1Migrations(db, (env as Env & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
}).TEST_MIGRATIONS));

it('serves a private directory with the same Queue, current screening counts and no claim tokens', async () => {
  const get = (path: string) => exports.default.fetch('https://example.com' + path);
  expect(await (await get('/companies')).text()).toContain('data-nav="companies"');
  const read = async () => {
    const response = await get('/api/companies');
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    return response.json<{companies: { status: string; queue: {id: number}[] }[]}>();
  };
  expect((await read()).companies).toEqual([]);
  try {
    await db.batch([
      db.prepare("INSERT INTO companies(id,name,approved) VALUES (808,'Example',1)"),
      db.prepare("INSERT INTO discovery_boards(provider,board_token,company_id,attempt_token) VALUES ('ashby','test',808,'private-claim')"),
      db.prepare(`INSERT INTO listings(id,company_id,title,apply_url,closed_on,dismissed_at) VALUES
        (1,808,'Active','https://example.com/1',NULL,NULL),(2,808,'Applied','https://example.com/2',NULL,NULL),
        (3,808,'Closed','https://example.com/3','2026-12-01',NULL),(4,808,'Dismissed','https://example.com/4',NULL,'2026-12-01T00:00:00Z')`),
      db.prepare("INSERT INTO applications(listing_id,status) VALUES (2,'Applied')"),
      db.prepare(`INSERT INTO discovered_postings(provider,board_token,company_id,posting_id,title,apply_url,discovered_at,
        screening_version,screening_decision,exclusion_reason) VALUES
        ('ashby','test',808,'1','A','https://example.com/a',?1,?2,'retain',NULL),
        ('ashby','test',808,'2','B','https://example.com/b',?1,?2,'exclude','sales'),
        ('ashby','test',808,'3','C','https://example.com/c',?1,?2-1,'retain',NULL),
        ('ashby','test',808,'4','D','https://example.com/d',?1,NULL,NULL,NULL)`).bind(at(-1), SCREENING_VERSION),
    ]);
    const data = await read();
    expect(JSON.stringify(data)).not.toContain('private-claim');
    expect(data.companies).toMatchObject([{ status: 'attention', boards: [
      { claimed: 1, state: 'interrupted', discovered: 4, retained: 1, excluded: 1 },
    ], queue: [{ id: 1 }] }]);
    const listings = await (await get('/api/listings')).json<{id: number}[]>();
    expect(data.companies[0].queue.map(l => l.id)).toEqual(listings.map(l => l.id));
    await db.prepare('UPDATE companies SET approved=0 WHERE id=808').run();
    expect((await read()).companies[0].status).toBe('excluded');
  } finally {
    await db.batch([
      db.prepare('DELETE FROM discovered_postings WHERE company_id=808'),
      db.prepare('DELETE FROM discovery_boards WHERE company_id=808'),
      db.prepare('DELETE FROM applications WHERE listing_id=2'),
      db.prepare('DELETE FROM listings WHERE company_id=808'),
      db.prepare('DELETE FROM companies WHERE id=808'),
    ]);
  }
});
