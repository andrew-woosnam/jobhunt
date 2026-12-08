import { env } from "cloudflare:workers";
import { applyD1Migrations } from "cloudflare:test";
import { it, expect } from "vitest";

it('atomically rejects conflicting legacy counts, then safely upgrades and preserves authoritative records', async () => {
  const migrations = (env as Env & {
    TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  }).TEST_MIGRATIONS;
  await applyD1Migrations(env.DB, migrations.filter(migration => migration.name < '0008'));
  await env.DB.batch([
    env.DB.prepare("INSERT INTO companies(id, name, approved) VALUES (500, 'Synthetic Upgrade Company', 0)"),
    env.DB.prepare(`INSERT INTO listings(id, company_id, title, apply_url, retrieved_field_count, fit_override, closed_on)
      VALUES (500, 500, 'Legacy retrieval', 'https://example.com/500', 2, 'Strong', '2026-11-01'),
        (501, 500, 'Conflicting counts', 'https://example.com/501', 3, NULL, NULL),
        (502, 500, 'Known empty form', 'https://example.com/502', 0, NULL, NULL),
        (503, 500, 'Failed form', 'https://example.com/503', NULL, NULL, NULL),
        (504, 500, 'No evidence', 'https://example.com/504', NULL, NULL, NULL)`),
    env.DB.prepare(`INSERT INTO application_forms(listing_id, status, field_count, checked_at, checked_on, error)
      VALUES (501, 'Retrieved', 4, '2026-12-01T12:34:56Z', NULL, NULL),
        (502, 'Retrieved', 0, NULL, '2026-11-30', NULL),
        (503, 'Failed', 1, NULL, NULL, 'Synthetic failure')`),
    env.DB.prepare("INSERT INTO applications(listing_id, applied_on, status) VALUES (500, '2026-10-31', 'Interviewing')"),
    env.DB.prepare("INSERT INTO application_questions(listing_id, field_id, position, question, draft_answer) VALUES (500, 'q', 0, 'Example?', 'Preserved draft')"),
  ]);
  const formsBefore = (await env.DB.prepare('SELECT * FROM application_forms ORDER BY listing_id').all()).results;
  const preflight = (env as Env & { TEST_PREFLIGHT_QUERIES: string[] }).TEST_PREFLIGHT_QUERIES;
  expect((await env.DB.batch(preflight.map(query => env.DB.prepare(query)))).map(result => result.results))
    .toEqual([[{ conflicting_legacy_counts: 1 }], [{ legacy_counts_to_transfer: 1 }], []]);
  await expect(applyD1Migrations(env.DB, migrations)).rejects.toThrow();
  expect((await env.DB.prepare('PRAGMA table_info(listings)').all()).results.map(column => column.name)).toContain('retrieved_field_count');
  expect((await env.DB.prepare('SELECT * FROM application_forms ORDER BY listing_id').all()).results).toEqual(formsBefore);
  expect(await env.DB.prepare("SELECT name FROM sqlite_master WHERE name = '_jh059_field_count_guard'").first()).toBeNull();
  // Explicitly reconcile the deprecated value to the authoritative count, then retry.
  await env.DB.prepare('UPDATE listings SET retrieved_field_count = 4 WHERE id = 501').run();
  await applyD1Migrations(env.DB, migrations);
  expect((await env.DB.prepare('PRAGMA table_info(listings)').all()).results.map(column => column.name)).not.toContain('retrieved_field_count');
  expect((await env.DB.prepare('SELECT listing_id,status,field_count,checked_at,checked_on,error FROM application_forms WHERE listing_id != 500 ORDER BY listing_id').all()).results).toEqual(formsBefore);
  expect(await env.DB.prepare('SELECT status, field_count, checked_on, checked_at FROM application_forms WHERE listing_id = 500').first())
    .toEqual({ status: 'Retrieved', field_count: 2, checked_on: null, checked_at: null });
  expect(await env.DB.prepare('SELECT * FROM application_forms WHERE listing_id = 504').first()).toBeNull();
  expect(await env.DB.prepare('SELECT fit_override, closed_on FROM listings WHERE id = 500').first())
    .toEqual({ fit_override: 'Strong', closed_on: '2026-11-01' });
  expect(await env.DB.prepare('SELECT status, applied_on FROM applications WHERE listing_id = 500').first())
    .toEqual({ status: 'Interviewing', applied_on: '2026-10-31' });
  expect(await env.DB.prepare('SELECT draft_answer FROM application_questions WHERE listing_id = 500').first())
    .toEqual({ draft_answer: 'Preserved draft' });
  expect(await env.DB.prepare('SELECT approved FROM companies WHERE id = 500').first()).toEqual({ approved: 0 });
  expect((await env.DB.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  // The migration runner remembers success; repeat application leaves records unchanged.
  const formsAfter = (await env.DB.prepare('SELECT * FROM application_forms ORDER BY listing_id').all()).results;
  await applyD1Migrations(env.DB, migrations);
  expect((await env.DB.prepare('SELECT * FROM application_forms ORDER BY listing_id').all()).results).toEqual(formsAfter);
});
