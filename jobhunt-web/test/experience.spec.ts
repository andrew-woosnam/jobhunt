import { env, exports } from 'cloudflare:workers';
import { applyD1Migrations } from 'cloudflare:test';
import { beforeAll, beforeEach, expect, it } from 'vitest';

const db = env.DB;
const origin = 'https://example.com';
const api = '/api/experience';
const get = (path: string) => exports.default.fetch(origin + path);
beforeAll(async () => {
	await applyD1Migrations(db, (env as Env & { TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] }).TEST_MIGRATIONS);
});
beforeEach(async () => {
	await db.batch([db.prepare('DELETE FROM candidate_experiences'), db.prepare('DELETE FROM candidate_employments')]);
});

it('serves only unarchived experiences through a separate private read', async () => {
	const page = await get('/experience');
	expect(page.headers.get('Cache-Control')).toBe('private, no-store');
	expect(await page.text()).toContain('data-nav="experience"');
	expect(await (await get(api)).json()).toEqual([]);
	await db.batch([
		db.prepare("INSERT INTO candidate_employments(id,employer,role,start_date) VALUES (1,'Example','Engineer','2025-02')"),
		db.prepare(`INSERT INTO candidate_experiences(id,employment_id,title,details,tags,status)
			VALUES (?1,1,'Replay','Synthetic narrative','["SQL"]','verified')`).bind('007/A'),
		db.prepare(`INSERT INTO candidate_experiences(id,employment_id,title,archived_at)
			VALUES ('old',1,'Archived','2026-01-02T10:00:00Z')`),
	]);
	const response = await get(api);
	expect(response.headers.get('Cache-Control')).toBe('private, no-store');
	expect(await response.json()).toEqual([{
		id: '007/A', employment_id: 1, employer: 'Example', role: 'Engineer', start_date: '2025-02', end_date: null,
		context: '', title: 'Replay', summary: '', details: 'Synthetic narrative', tags: ['SQL'], status: 'verified',
		caveats: '', sources: '',
	}]);
	for (const path of ['/api/companies', '/api/workspace', '/api/listings']) {
		expect(await (await get(path)).text()).not.toContain('Synthetic narrative');
	}
	expect((await exports.default.fetch('https://example.com' + api, { method: 'POST' })).status).toBe(405);
});

async function post(payload: unknown, expected: number, source = origin, type = 'application/json') {
	const response = await exports.default.fetch(origin + api + '/change', {
		method: 'POST', headers: { Origin: source, 'Content-Type': type }, body: JSON.stringify(payload),
	});
	expect(response.status).toBe(expected);
	expect(response.headers.get('Cache-Control')).toBe('private, no-store');
	return response.json<{ id: string; records: { id: string; updated_at: string; archived_at: string | null }[] }>();
}

const minimal = { title: 'First note', employment_id: 1 };
const create = { action: 'create', fields: minimal };

it('rejects unauthorized, malformed or incomplete changes without writing', async () => {
	expect((await get(api + '/change')).status).toBe(405);
	await post(create, 403, 'https://other.example.com');
	await post(create, 415, origin, 'text/plain');
	await post({ ...create, id: 'supplied' }, 400);
	await post({ ...create, fields: { ...minimal, details: 'x'.repeat(150001) } }, 413);
	await post(create, 400); // No such employment.
	await db.prepare("INSERT INTO candidate_employments(id,employer,role) VALUES (1,'Example','Engineer')").run();
	for (const invalid of [{ title: '  ' }, { employment_id: null }, { status: 'pending' }, { tags: 'x' },
		{ tags: ['x', 2] }, { tags: [' '] }, { created_at: '2026-01-02T10:00:00Z' }]) {
		await post({ action: 'create', fields: { ...minimal, ...invalid } }, 400);
	}
	const missing = { id: 'missing', updated_at: '2026-01-02T10:00:00Z' };
	await post({ action: 'archive', ...missing }, 404);
	await post({ action: 'delete', ...missing }, 400);
	await post({ action: 'edit', ...missing, fields: minimal }, 400);
	expect(await (await get(api)).json()).toEqual([]);
});

it('creates the first note, guards every change and preserves contents through archive and restore', async () => {
	await db.prepare("INSERT INTO candidate_employments(id,employer,role) VALUES (1,'Example','Engineer'),(2,'Other','Lead')").run();
	expect(await (await get(api + '?library=1')).json()).toMatchObject({ records: [], employments: [{ id: 1 }, { id: 2 }] });
	const created = await post(create, 201);
	const id = created.id;
	expect(id).toMatch(/^[\da-f-]{36}$/);
	const read = () => db.prepare('SELECT * FROM candidate_experiences WHERE id=?').bind(id).first();
	const first = created.records[0];
	expect(await read()).toMatchObject({ ...minimal, id, created_at: first.updated_at, status: 'needs-detail', archived_at: null });
	const fields = { title: "Station's log", employment_id: 2, summary: 'Test', details: '## Log', tags: ['A, B', 'SQL'],
		caveats: 'Trial only', status: 'verified', sources: 'Lab book' };
	const edit = { action: 'edit', id, updated_at: first.updated_at, fields };
	await post({ ...edit, fields: { ...fields, employment_id: 3 } }, 400);
	const edited = (await post(edit, 200)).records[0];
	expect(edited).toMatchObject({ ...fields, employer: 'Other', id });
	expect(Date.parse(edited.updated_at)).toBeGreaterThan(Date.parse(first.updated_at));
	await post({ ...edit, fields: { ...fields, title: 'Stale' } }, 409);
	await post({ action: 'archive', id, updated_at: first.updated_at }, 409);
	const archive = { action: 'archive', id, updated_at: edited.updated_at };
	const archived = (await post(archive, 200)).records[0];
	expect(archived).toMatchObject({ ...edited, updated_at: archived.updated_at, archived_at: archived.updated_at });
	expect(await (await get(api)).json()).toEqual([]);
	await post({ ...edit, updated_at: archived.updated_at }, 409);
	await post({ ...archive, updated_at: archived.updated_at }, 409);
	const restore = { action: 'restore', id, updated_at: archived.updated_at };
	const restored = (await post(restore, 200)).records[0];
	expect(restored).toEqual({ ...edited, updated_at: restored.updated_at });
	expect(Date.parse(restored.updated_at)).toBeGreaterThan(Date.parse(archived.updated_at));
	await post(archive, 409);
	await post({ ...archive, updated_at: restored.updated_at }, 200);
	await post(restore, 409);
	expect(await read()).toMatchObject({ ...fields, tags: JSON.stringify(fields.tags), id, created_at: first.updated_at });
});
