import { env, exports } from "cloudflare:workers";
import { applyD1Migrations } from "cloudflare:test";
import { beforeAll, beforeEach, afterEach, it, expect } from "vitest";

beforeAll(async () => {
  await applyD1Migrations(env.DB, (env as Env & {
    TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  }).TEST_MIGRATIONS);
});
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO companies (id, name) VALUES (300, 'Synthetic History Company')"),
    env.DB.prepare(`INSERT INTO listings (id, company_id, title, apply_url, closed_on, dismissed_on)
      VALUES (300, 300, 'Active role', 'https://example.com/300', NULL, NULL),
        (301, 300, 'Historical closure', 'https://example.com/301', '2026-11-01', NULL),
        (302, 300, 'Historical dismissal', 'https://example.com/302', NULL, '2026-11-02'),
        (303, 300, 'Submitted role', 'https://example.com/303', NULL, NULL)`),
    env.DB.prepare("INSERT INTO applications(listing_id, applied_on, status) VALUES (303, '2026-12-01', 'Interviewing')"),
  ]);
});
afterEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM applications WHERE listing_id BETWEEN 300 AND 303'),
    env.DB.prepare('DELETE FROM listings WHERE company_id = 300'),
    env.DB.prepare('DELETE FROM companies WHERE id = 300'),
  ]);
});

function post(id: number, action: string, body: Record<string, string> = {}, origin = 'https://example.com') {
  return exports.default.fetch(`https://example.com/listings/${id}/${action}`, {
    method: 'POST', redirect: 'manual',
    headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
}

it('uses History for all listings outside the queue, including never-applied closures and dismissals', async () => {
  const queue = await (await exports.default.fetch('https://example.com/api/listings')).json() as {id: number}[];
  expect(queue.map(row => row.id)).toEqual([300]);
  const html = await (await exports.default.fetch('https://example.com/history')).text();
  expect(html).toContain('<h1>History</h1>');
  expect(html).toContain('3 records');
  expect(html).toContain('href="/history" aria-current="page">History');
  expect(html).not.toContain('Active role');
  for (const label of ['Historical closure', 'Historical dismissal', 'Submitted role', 'Not applied', 'Interviewing', 'Posting closed', 'Dismissed from queue']) {
    expect(html).toContain(label);
  }
  expect(html.indexOf('Submitted role')).toBeLessThan(html.indexOf('Historical dismissal'));
  for (const id of [301, 302, 303]) {
    const detail = await (await exports.default.fetch(`https://example.com/listings/${id}`)).text();
    expect(detail).toContain('Back to history');
    expect(detail).toContain('>View posting</a>');
  }
  const redirect = await exports.default.fetch('https://example.com/applications', { redirect: 'manual' });
  expect(redirect.status).toBe(308);
  expect(redirect.headers.get('location')).toBe('https://example.com/history');
});

it('closes postings idempotently without creating or altering an application', async () => {
  const before = new Date().toISOString();
  expect((await post(300, 'close')).status).toBe(303);
  const closed = await env.DB.prepare('SELECT closed_at FROM listings WHERE id = 300').first<{closed_at: string}>();
  expect(closed!.closed_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  expect(closed!.closed_at >= before).toBe(true);
  expect(closed!.closed_at <= new Date().toISOString()).toBe(true);
  expect((await post(300, 'close')).status).toBe(303);
  expect(await env.DB.prepare('SELECT closed_at FROM listings WHERE id = 300').first()).toEqual(closed);
  expect(await env.DB.prepare('SELECT * FROM applications WHERE listing_id = 300').first()).toBeNull();
  const history = await (await exports.default.fetch('https://example.com/history')).text();
  expect(history).toContain('4 records');
  const queue = await (await exports.default.fetch('https://example.com/api/listings')).json();
  expect(queue).toEqual([]);
  await post(303, 'close');
  expect(await env.DB.prepare('SELECT applied_on, status FROM applications WHERE listing_id = 303').first())
    .toEqual({ applied_on: '2026-12-01', status: 'Interviewing' });
  const detail = await (await exports.default.fetch('https://example.com/listings/303')).text();
  expect(detail).toContain('Posting closed');
  expect(detail).toContain('Application status: <strong>Interviewing</strong>');
  expect(detail).not.toContain('>Mark closed</button>');
});

it('preserves historical date-only closure precision on repeat closure and late bookkeeping', async () => {
  expect((await post(301, 'close')).status).toBe(303);
  expect(await env.DB.prepare('SELECT closed_at, closed_on FROM listings WHERE id = 301').first())
    .toEqual({ closed_at: null, closed_on: '2026-11-01' });
  expect((await post(301, 'apply', { applied_on: '2026-10-31' })).status).toBe(303);
  expect(await env.DB.prepare('SELECT applied_on, status FROM applications WHERE listing_id = 301').first())
    .toEqual({ applied_on: '2026-10-31', status: 'Applied' });
  expect(await env.DB.prepare('SELECT closed_at, closed_on FROM listings WHERE id = 301').first())
    .toEqual({ closed_at: null, closed_on: '2026-11-01' });
});

it('rejects unsafe closure requests and reports missing listings without writes', async () => {
  const endpoint = 'https://example.com/listings/300/close';
  expect((await exports.default.fetch(endpoint)).status).toBe(405);
  expect((await post(300, 'close', {}, 'https://other.example')).status).toBe(403);
  expect((await exports.default.fetch(endpoint, { method: 'POST', headers: { Origin: 'https://example.com', 'Content-Type': 'application/json' }, body: '{}' })).status).toBe(415);
  expect((await exports.default.fetch(endpoint, { method: 'POST', body: new URLSearchParams() })).status).toBe(403);
  expect((await post(99999, 'close')).status).toBe(404);
  expect(await env.DB.prepare('SELECT closed_at FROM listings WHERE id = 300').first()).toEqual({ closed_at: null });
});

it('edits application lifecycle independently of availability and preserves application dates', async () => {
  let previous = 'Interviewing';
  for (const status of ['Applied', 'Interviewing', 'Offer', 'Accepted', 'Rejected', 'Withdrawn', 'Closed']) {
    const response = await post(303, 'status', { status, previous_status: previous });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('https://example.com/listings/303');
    expect(await env.DB.prepare('SELECT applied_on, status FROM applications WHERE listing_id = 303').first())
      .toEqual({ applied_on: '2026-12-01', status });
    expect(await env.DB.prepare('SELECT closed_at, closed_on, dismissed_at, dismissed_on FROM listings WHERE id = 303').first())
      .toEqual({ closed_at: null, closed_on: null, dismissed_at: null, dismissed_on: null });
    previous = status;
  }
  const detail = await (await exports.default.fetch('https://example.com/listings/303')).text();
  expect(detail).toContain('<option selected>Closed</option>');
  expect(detail).toContain('name="previous_status" value="Closed"');
  expect(detail).not.toContain('<strong>Posting closed</strong>');
  expect((await post(303, 'status', { status: 'Closed', previous_status: 'Closed' })).status).toBe(303);
  await post(303, 'close');
  const availability = await env.DB.prepare('SELECT closed_at FROM listings WHERE id = 303').first();
  expect((await post(303, 'status', { status: 'Offer', previous_status: 'Closed' })).status).toBe(303);
  expect(await env.DB.prepare('SELECT closed_at FROM listings WHERE id = 303').first()).toEqual(availability);
});

it('rejects invalid, unsafe, stale and nonexistent application updates without creating applications', async () => {
  const endpoint = 'https://example.com/listings/303/status';
  expect((await exports.default.fetch(endpoint)).status).toBe(405);
  expect((await post(303, 'status', { status: 'Unknown', previous_status: 'Interviewing' })).status).toBe(400);
  expect((await post(303, 'status', { status: 'Applied' })).status).toBe(400);
  expect((await post(303, 'status', { status: 'Rejected', previous_status: 'Applied' })).status).toBe(409);
  expect((await post(303, 'status', {}, 'https://other.example')).status).toBe(403);
  expect((await exports.default.fetch(endpoint, { method: 'POST', headers: { Origin: 'https://example.com', 'Content-Type': 'application/json' }, body: '{}' })).status).toBe(415);
  for (const id of [300, 99999]) {
    expect((await post(id, 'status', { status: 'Applied', previous_status: 'Interviewing' })).status).toBe(404);
  }
  expect(await env.DB.prepare('SELECT status FROM applications WHERE listing_id = 303').first()).toEqual({ status: 'Interviewing' });
  expect(await env.DB.prepare('SELECT * FROM applications WHERE listing_id = 300').first()).toBeNull();
});

it('preserves and escapes historical custom status until an explicit supported replacement', async () => {
  await env.DB.prepare('UPDATE applications SET status = ? WHERE listing_id = 303').bind('<b>Legacy status</b>').run();
  const detail = await (await exports.default.fetch('https://example.com/listings/303')).text();
  expect(detail).toContain('<option selected>&lt;b&gt;Legacy status&lt;/b&gt;</option>');
  expect(detail).not.toContain('<option selected><b>');
  expect((await post(303, 'status', { status: 'Interviewing', previous_status: '<b>Legacy status</b>' })).status).toBe(303);
  // A stale browser form cannot overwrite the newer explicit decision.
  expect((await post(303, 'status', { status: 'Rejected', previous_status: '<b>Legacy status</b>' })).status).toBe(409);
});
