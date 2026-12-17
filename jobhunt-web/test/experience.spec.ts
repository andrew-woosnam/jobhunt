import { env, exports } from 'cloudflare:workers';
import { applyD1Migrations } from 'cloudflare:test';
import { expect, it } from 'vitest';

it('serves only unarchived experiences through a separate private read', async () => {
	const db = env.DB;
	await applyD1Migrations(db, (env as Env & { TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] }).TEST_MIGRATIONS);
	const get = (path: string) => exports.default.fetch('https://example.com' + path);
	const api = '/api/experience';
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
