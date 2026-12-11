import { env, exports } from 'cloudflare:workers';
import { applyD1Migrations } from 'cloudflare:test';
import { beforeAll, beforeEach, afterEach, expect, it } from 'vitest';

beforeAll(async () => {
	await applyD1Migrations(env.DB, (env as Env & { TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] }).TEST_MIGRATIONS);
});
beforeEach(async () => {
	await env.DB.batch([
		env.DB.prepare("INSERT INTO companies(id,name,approved,notes) VALUES(900,'Synthetic UX Company',NULL,'Preserved notes')"),
		env.DB.prepare(
			"INSERT INTO listings(id,company_id,title,apply_url,fit_override,closed_on) VALUES(900,900,'UX Role','https://example.com/ux','Strong','2026-11-01')",
		),
		env.DB.prepare(
			"INSERT INTO application_questions(id,listing_id,field_id,position,question,draft_answer,disposition,type,required) VALUES(900,900,'why',0,'Why this role?',NULL,'Needs Input','textarea',1)",
		),
		env.DB.prepare("INSERT INTO application_forms(listing_id,status,field_count) VALUES(900,'Retrieved',1)"),
	]);
});
afterEach(async () => {
	await env.DB.batch([
		env.DB.prepare('DELETE FROM applications WHERE listing_id=900'),
		env.DB.prepare('DELETE FROM application_questions WHERE listing_id=900'),
		env.DB.prepare('DELETE FROM application_forms WHERE listing_id=900'),
		env.DB.prepare('DELETE FROM listings WHERE id=900'),
		env.DB.prepare('DELETE FROM companies WHERE id=900'),
	]);
});
const endpoint = 'https://example.com/api/workspace/change';
function change(kind: string, before: unknown, after: unknown, application_id?: number) {
	return exports.default.fetch(endpoint, {
		method: 'POST',
		headers: { Origin: 'https://example.com', 'Content-Type': 'application/json' },
		body: JSON.stringify({ kind, id: 900, before, after, application_id }),
	});
}
async function data() {
	return (await (await exports.default.fetch('https://example.com/api/workspace')).json()) as {
		listings: { id: number; coverage: { known: boolean; drafted: number | null; total: number | null; remaining: number | null } }[];
	};
}

it('saves drafts with compare-and-swap and updates conservative readiness without altering question evidence', async () => {
	expect((await data()).listings[0].coverage).toEqual({ known: true, drafted: 0, total: 1, remaining: 1 });
	expect((await change('question', { draft_answer: null }, { draft_answer: 'Saved draft' })).status).toBe(200);
	expect((await data()).listings[0].coverage).toEqual({ known: true, drafted: 1, total: 1, remaining: 0 });
	expect((await change('question', { draft_answer: null }, { draft_answer: 'Stale draft' })).status).toBe(409);
	expect(
		await env.DB.prepare('SELECT draft_answer,disposition,field_id,type,required FROM application_questions WHERE id=900').first(),
	).toEqual({ draft_answer: 'Saved draft', disposition: 'Needs Input', field_id: 'why', type: 'textarea', required: 1 });
	await env.DB.prepare('UPDATE application_questions SET required=NULL WHERE id=900').run();
	expect((await data()).listings[0].coverage).toEqual({ known: false, drafted: null, total: null, remaining: null });
});

it('restores exact historical precision on posting undo and rejects stale undo without affecting applications', async () => {
	const before = { closed_at: null, closed_on: '2026-11-01', dismissed_at: null, dismissed_on: null };
	const after = { ...before, closed_on: null };
	expect((await change('listing', before, after)).status).toBe(200);
	expect((await change('listing', after, before)).status).toBe(200);
	expect((await change('listing', after, before)).status).toBe(409);
	expect(await env.DB.prepare('SELECT closed_on,closed_at,fit_override FROM listings WHERE id=900').first()).toEqual({
		closed_on: '2026-11-01',
		closed_at: null,
		fit_override: 'Strong',
	});
	expect(await env.DB.prepare('SELECT * FROM applications WHERE listing_id=900').first()).toBeNull();
});

it('persists applied bookkeeping and guarded undo, with lifecycle edits independent of closure', async () => {
	const applied = { status: 'Applied', applied_on: '2026-12-08' };
	const response = await change('application', null, applied);
	expect(response.status).toBe(200);
	const result = (await response.json()) as { record: { id: number } };
	const id = result.record.id;
	expect((await change('application', null, applied)).status).toBe(409);
	expect((await change('application', applied, { ...applied, status: 'Interviewing' }, id)).status).toBe(200);
	expect((await change('application', applied, null, id)).status).toBe(409);
	expect((await change('application', { ...applied, status: 'Interviewing' }, applied, id)).status).toBe(200);
	expect((await change('application', applied, null, id + 1)).status).toBe(409);
	expect((await change('application', applied, null, id)).status).toBe(200);
	expect(await env.DB.prepare('SELECT closed_on FROM listings WHERE id=900').first()).toEqual({ closed_on: '2026-11-01' });
	expect(await env.DB.prepare('SELECT * FROM applications WHERE listing_id=900').first()).toBeNull();
});

it('removes and restores a historical application with an unknown date independently of the listing', async () => {
	const rejected = { status: 'Rejected', applied_on: null };
	const { id } = (await env.DB.prepare("INSERT INTO applications(listing_id,status) VALUES(900,'Rejected') RETURNING id").first<{ id: number }>())!;
	await env.DB.prepare("UPDATE listings SET dismissed_on='2026-12-01', notes='Keep this note' WHERE id=900").run();
	await env.DB.prepare("UPDATE application_questions SET draft_answer='Keep this draft' WHERE id=900").run();

	expect((await change('application', rejected, null, id)).status).toBe(200);
	expect((await change('application', rejected, null, id)).status).toBe(409);
	expect(await env.DB.prepare('SELECT * FROM applications WHERE listing_id=900').first()).toBeNull();
	expect(await env.DB.prepare('SELECT dismissed_on,notes FROM listings WHERE id=900').first()).toEqual({
		dismissed_on: '2026-12-01',
		notes: 'Keep this note',
	});
	expect(await env.DB.prepare('SELECT draft_answer FROM application_questions WHERE id=900').first()).toEqual({ draft_answer: 'Keep this draft' });
	expect((await change('application', null, rejected)).status).toBe(400);
	expect((await change('application', null, rejected, id)).status).toBe(200);
	expect((await change('application', null, rejected, id)).status).toBe(409);
	expect(await env.DB.prepare('SELECT status,applied_on FROM applications WHERE listing_id=900').first()).toEqual(rejected);
});

it('rejects a stale confirmation after the application is recorded again with the same date and status', async () => {
	const applied = { status: 'Applied', applied_on: '2026-12-08' };
	const first = await change('application', null, applied);
	const { record: { id } } = (await first.json()) as { record: { id: number } };
	expect((await change('application', applied, null, id)).status).toBe(200);
	expect((await change('application', null, applied)).status).toBe(200);
	expect((await change('application', applied, null, id)).status).toBe(409);
	expect(await env.DB.prepare('SELECT status,applied_on FROM applications WHERE listing_id=900').first()).toEqual(applied);
});

it('updates nullable employer decisions in place and rejects stale changes', async () => {
	const before = { name: 'Synthetic UX Company', careers_url: null, description: null, notes: 'Preserved notes', approved: null };
	for (const approved of [1, 0, null]) {
		const after = { ...before, approved };
		expect((await change('company', before, after)).status).toBe(200);
		if (approved !== null) expect((await change('company', before, { ...before, notes: 'Stale write' })).status).toBe(409);
		expect(await env.DB.prepare('SELECT approved,notes FROM companies WHERE id=900').first()).toEqual({
			approved,
			notes: 'Preserved notes',
		});
		expect((await change('company', after, before)).status).toBe(200);
	}
});

it('rejects unsafe, malformed, oversized and unsupported changes before writing', async () => {
	expect((await exports.default.fetch(endpoint)).status).toBe(405);
	expect((await exports.default.fetch(endpoint, { method: 'POST', body: '{}' })).status).toBe(403);
	expect(
		(
			await exports.default.fetch(endpoint, {
				method: 'POST',
				headers: { Origin: 'https://example.com', 'Content-Type': 'text/plain' },
				body: '{}',
			})
		).status,
	).toBe(415);
	for (const body of [
		'null',
		'[]',
		'{',
		'{"kind":"__proto__","id":900}',
		JSON.stringify({ kind: 'question', id: 900, before: { draft_answer: null }, after: { draft_answer: 'a', question: 'tamper' } }),
	]) {
		expect(
			(
				await exports.default.fetch(endpoint, {
					method: 'POST',
					headers: { Origin: 'https://example.com', 'Content-Type': 'application/json' },
					body,
				})
			).status,
		).toBe(400);
	}
	expect((await change('application', null, { status: 'Applied', applied_on: '2026-02-30' })).status).toBe(400);
	expect((await change('application', { status: 'Applied', applied_on: '2026-12-08' }, null)).status).toBe(400);
	expect((await change('question', { draft_answer: null }, { draft_answer: 'x'.repeat(100001) })).status).toBe(400);
	expect(await env.DB.prepare('SELECT draft_answer FROM application_questions WHERE id=900').first()).toEqual({ draft_answer: null });
});
