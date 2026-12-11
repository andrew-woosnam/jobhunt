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
    env.DB.prepare("INSERT INTO companies(id, name) VALUES (400, 'Synthetic Coverage Company')"),
    env.DB.prepare("INSERT INTO listings(id, company_id, title, apply_url) VALUES (400, 400, 'Synthetic Coverage Role', 'https://example.com/400')"),
  ]);
});
afterEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM application_questions WHERE listing_id = 400'),
    env.DB.prepare('DELETE FROM application_forms WHERE listing_id = 400'),
    env.DB.prepare('DELETE FROM listings WHERE id = 400'),
    env.DB.prepare('DELETE FROM companies WHERE id = 400'),
  ]);
});

type Case = { name: string; status: string | null; count: number | null; fields: [string | null, string | null][]; label: string };
const cases: Case[] = [
  { name: 'missing form', status: null, count: null, fields: [], label: 'Unknown' },
  { name: 'missing count', status: 'Retrieved', count: null, fields: [], label: 'Unknown' },
  { name: 'verified empty form', status: 'Retrieved', count: 0, fields: [], label: 'No drafts needed' },
  { name: 'failed empty form', status: 'Failed', count: 0, fields: [], label: 'Unknown' },
  { name: 'unsupported form', status: 'Unsupported ATS', count: 0, fields: [], label: 'Unknown' },
  { name: 'missing fields', status: 'Retrieved', count: 2, fields: [['Answer', null]], label: 'Unknown' },
  { name: 'extra fields', status: 'Retrieved', count: 0, fields: [['Answer', null]], label: 'Unknown' },
  { name: 'unclassified blank question', status: 'Retrieved', count: 1, fields: [[null, null]], label: '0/1' },
  { name: 'whitespace draft', status: 'Retrieved', count: 1, fields: [['   ', null]], label: '0/1' },
  { name: 'routine field', status: 'Retrieved', count: 1, fields: [[null, 'Not Needed']], label: 'No drafts needed' },
  { name: 'needs input', status: 'Retrieved', count: 1, fields: [[null, 'Needs Input']], label: '0/1' },
  { name: 'draft resolves needs input', status: 'Retrieved', count: 1, fields: [['Answer', 'Needs Input']], label: '1/1' },
  { name: 'partial drafts', status: 'Retrieved', count: 2, fields: [['Answer', null], [null, 'Needs Input']], label: '1/2' },
  { name: 'failed with stale complete drafts', status: 'Failed', count: 1, fields: [['Answer', null]], label: 'Unknown' },
];

it.each(cases)('derives coverage from authoritative form evidence: $name', async ({status, count, fields, label}) => {
  if (status) {
    await env.DB.prepare('INSERT INTO application_forms(listing_id, status, field_count) VALUES (400, ?, ?)').bind(status, count).run();
  }
  for (const [position, [draft, disposition]] of fields.entries()) {
    await env.DB.prepare("INSERT INTO application_questions(listing_id, field_id, position, question, draft_answer, disposition,type,required) VALUES (400, ?, ?, ?, ?, ?,'textarea',1)")
      .bind(String(position), position, `Synthetic question ${position}`, draft, disposition).run();
  }
  const data = await (await exports.default.fetch('https://example.com/api/workspace')).json() as {listings: {coverage:{known:boolean;drafted:number|null;total:number|null}}[]};
  const coverage=data.listings[0].coverage;
  const actual=!coverage.known?'Unknown':coverage.total?coverage.drafted+'/'+coverage.total:'No drafts needed';
  expect(actual).toBe(label);
  expect(await (await exports.default.fetch('https://example.com/api/listings')).json()).toEqual([
    { id: 400, company: 'Synthetic Coverage Company', title: 'Synthetic Coverage Role', apply_url: 'https://example.com/400', fit: null },
  ]);
});
