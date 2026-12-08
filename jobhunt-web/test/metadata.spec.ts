import { env } from "cloudflare:workers";
import { applyD1Migrations } from "cloudflare:test";
import { beforeAll, it, expect } from "vitest";

beforeAll(async () => {
  await applyD1Migrations(env.DB, (env as Env & {
    TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  }).TEST_MIGRATIONS);
});

it("stores optional salary bounds and exact UTC check timestamps without changing fit", async () => {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO companies (id, name) VALUES (201, 'Synthetic Company')"),
    env.DB.prepare("INSERT INTO listings (id, company_id, title, apply_url, fit_override) VALUES (201, 201, 'Synthetic Role', 'https://example.com/201', 'Strong')"),
  ]);
  try {
    expect(await env.DB.prepare('SELECT salary_min, salary_max, last_checked_at FROM listings WHERE id = 201').first())
      .toEqual({ salary_min: null, salary_max: null, last_checked_at: null });
    await env.DB.prepare("UPDATE listings SET salary_min = 0, salary_max = 150000, last_checked_at = '2026-12-08T20:30:00Z' WHERE id = 201").run();
    for (const column of ['salary_min', 'salary_max']) {
      await expect(env.DB.prepare(`UPDATE listings SET ${column} = -1 WHERE id = 201`).run()).rejects.toThrow();
    }
    expect(await env.DB.prepare('SELECT fit_override, salary_min, salary_max, last_checked_at FROM listings WHERE id = 201').first())
      .toEqual({ fit_override: 'Strong', salary_min: 0, salary_max: 150000, last_checked_at: '2026-12-08T20:30:00Z' });
  } finally {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM listings WHERE id = 201'),
      env.DB.prepare('DELETE FROM companies WHERE id = 201'),
    ]);
  }
});

it("keeps company approval unknown until explicitly decided and rejects invalid decisions", async () => {
  await env.DB.prepare("INSERT INTO companies (id, name, notes) VALUES (200, 'Synthetic Company', 'Keep this decision context')").run();
  try {
    expect(await env.DB.prepare('SELECT approved, description, notes FROM companies WHERE id = 200').first())
      .toEqual({ approved: null, description: null, notes: 'Keep this decision context' });
    for (const approved of [0, 1, null]) {
      await env.DB.prepare('UPDATE companies SET approved = ?, description = ? WHERE id = 200')
        .bind(approved, 'Synthetic description').run();
    }
    await expect(env.DB.prepare('UPDATE companies SET approved = 2 WHERE id = 200').run()).rejects.toThrow();
    expect(await env.DB.prepare('SELECT approved, description FROM companies WHERE id = 200').first())
      .toEqual({ approved: null, description: 'Synthetic description' });
  } finally {
    await env.DB.prepare('DELETE FROM companies WHERE id = 200').run();
  }
});

it("stores form outcomes and question metadata without overwriting drafts or inventing precision", async () => {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO companies (id, name) VALUES (202, 'Synthetic Company')"),
    env.DB.prepare("INSERT INTO listings (id, company_id, title, apply_url) VALUES (202, 202, 'Synthetic Role', 'https://example.com/202')"),
    env.DB.prepare("INSERT INTO application_forms (listing_id, status, checked_at, field_count) VALUES (202, 'Retrieved', '2026-12-01T12:00:00Z', 1)"),
    env.DB.prepare("INSERT INTO application_questions (listing_id, field_id, position, question, draft_answer, type, required, instructions, options) VALUES (202, 'q', 0, 'Example?', 'Preserved draft', 'select', 1, 'Choose one', '[\"A\",\"B\"]')"),
  ]);
  try {
    await expect(env.DB.prepare("INSERT INTO application_forms (listing_id, status) VALUES (202, 'Failed')").run()).rejects.toThrow();
    await expect(env.DB.prepare("INSERT INTO application_forms (listing_id, status) VALUES (99999, 'Failed')").run()).rejects.toThrow();
    await expect(env.DB.prepare("UPDATE application_forms SET status = 'Unknown' WHERE listing_id = 202").run()).rejects.toThrow();
    await expect(env.DB.prepare('UPDATE application_forms SET field_count = -1 WHERE listing_id = 202').run()).rejects.toThrow();
    await expect(env.DB.prepare('UPDATE application_questions SET required = 2 WHERE listing_id = 202').run()).rejects.toThrow();
    for (const status of ['Failed', 'Unsupported ATS', 'Retrieved']) {
      await env.DB.prepare('UPDATE application_forms SET status = ? WHERE listing_id = 202').bind(status).run();
    }
    expect(await env.DB.prepare('SELECT checked_at, field_count FROM application_forms WHERE listing_id = 202').first())
      .toEqual({ checked_at: '2026-12-01T12:00:00Z', field_count: 1 });
    expect(await env.DB.prepare('SELECT draft_answer, type, required, instructions, options FROM application_questions WHERE listing_id = 202').first())
      .toEqual({ draft_answer: 'Preserved draft', type: 'select', required: 1, instructions: 'Choose one', options: '["A","B"]' });
    expect((await env.DB.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  } finally {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM application_questions WHERE listing_id = 202'),
      env.DB.prepare('DELETE FROM application_forms WHERE listing_id = 202'),
      env.DB.prepare('DELETE FROM listings WHERE id = 202'),
      env.DB.prepare('DELETE FROM companies WHERE id = 202'),
    ]);
  }
});

it('runs the operator integrity queries through the D1 binding', async () => {
  const queries = (env as Env & { TEST_INTEGRITY_QUERIES: string[] }).TEST_INTEGRITY_QUERIES;
  const results = await env.DB.batch(queries.map(query => env.DB.prepare(query)));
  expect(results.map(result => result.results)).toEqual([
    [], [{ duplicate_application_identities: 0 }], [{ duplicate_question_identities: 0 }],
    [{ orphan_form_records: 0 }], [], [{ name: 'field_count' }],
    [{ retrieved_forms_with_missing_or_mismatched_fields: 0 }],
  ]);
});
