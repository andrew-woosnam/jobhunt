import { discoverApprovedBoard } from './discovery';
import { companyDirectory } from './companies';
import { handleMcp } from './mcp';
import { screenOutstandingPostings } from './title-screening-d1';
import { newApplicationId, queueWhere, workspaceData, workspaceMutation, workspacePage } from './workspace';

const applicationStatuses = ['Applied', 'Interviewing', 'Offer', 'Accepted', 'Rejected', 'Withdrawn', 'Closed'];

async function updateListing(request: Request, db: D1Database, id: string, action: string) {
	if (request.headers.get('Origin') !== new URL(request.url).origin) {
		return new Response('Origin mismatch', { status: 403 });
	}
	if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
		return new Response('Expected a form', { status: 415 });
	}
	const form = await request.formData();
	const detailUrl = new URL('/listings/' + id, request.url).href;
	if (action === 'close') {
		const changed = await db
			.prepare(
				`UPDATE listings
      SET closed_at = CASE WHEN closed_on IS NULL THEN coalesce(closed_at, ?) ELSE closed_at END
      WHERE id = ? RETURNING id`,
			)
			.bind(new Date().toISOString(), id)
			.first();
		return changed ? Response.redirect(detailUrl, 303) : new Response('Listing not found', { status: 404 });
	}
	if (action === 'status') {
		const status = form.get('status');
		const previous = form.get('previous_status');
		if (typeof status !== 'string' || !applicationStatuses.includes(status) || typeof previous !== 'string' || !previous.trim()) {
			return new Response('Invalid application status', { status: 400 });
		}
		const changed = await db
			.prepare(
				`UPDATE applications SET status = ?
      WHERE listing_id = ? AND status = ? RETURNING listing_id`,
			)
			.bind(status, id, previous)
			.first();
		if (changed) return Response.redirect(detailUrl, 303);
		const exists = await db.prepare('SELECT listing_id FROM applications WHERE listing_id = ?').bind(id).first();
		return exists
			? new Response('Application changed; reload before updating its status', { status: 409 })
			: new Response('Application not found', { status: 404 });
	}
	const date = form.get('applied_on');
	const parsed = new Date(date + 'T00:00:00Z');
	if (
		typeof date !== 'string' ||
		!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
		!Number.isFinite(parsed.getTime()) ||
		parsed.toISOString().slice(0, 10) !== date
	) {
		return new Response('Enter a valid application date', { status: 400 });
	}
	const exists = await db.prepare('SELECT id FROM listings WHERE id = ?').bind(id).first();
	if (!exists) return new Response('Listing not found', { status: 404 });
	await db
		.prepare(
			`INSERT INTO applications(id, listing_id, applied_on, status)
    VALUES (?, ?, ?, 'Applied') ON CONFLICT(listing_id) DO NOTHING`,
		)
		.bind(newApplicationId(), id, date)
		.run();
	return Response.redirect(detailUrl, 303);
}

export default {
	async scheduled(event, env) {
		switch (event.cron) {
			case '26 * * * *':
				try {
					console.info('ATS discovery', await discoverApprovedBoard(env.DB));
				} catch (error) {
					console.error('ATS discovery', { status: 'failed' });
					throw error;
				}
				return;
			case '56 * * * *':
				try {
					const counts = await screenOutstandingPostings(env.DB);
					console.info('Title screening', { status: counts.screened ? 'ok' : 'idle', ...counts });
				} catch (error) {
					console.error('Title screening', { status: 'failed' });
					throw error;
				}
				return;
			default:
				throw new Error('Unexpected Cron expression: ' + event.cron);
		}
	},
	async fetch(request, env) {
		const path = new URL(request.url).pathname;
		if (path === '/mcp') return handleMcp(request, env);
		if (path === '/api/workspace/change') return workspaceMutation(request, env.DB);
		const action = /^\/listings\/([1-9]\d*)\/(apply|close|status)$/.exec(path);
		if (action) {
			if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
			return updateListing(request, env.DB, action[1], action[2]);
		}
		if (request.method !== 'GET' && request.method !== 'HEAD')
			return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
		if (path === '/api/workspace') return Response.json(await workspaceData(env.DB), { headers: { 'Cache-Control': 'private, no-store' } });
		if (path === '/api/companies') return Response.json(await companyDirectory(env.DB), { headers: { 'Cache-Control': 'private, no-store' } });
		if (path === '/api/experience') {
			const { results } = await env.DB.prepare(
				`SELECT x.id, x.employment_id, x.title, x.summary, x.details, x.tags, x.caveats, x.status, x.sources,
				        e.employer, e.role, e.start_date, e.end_date, e.context
				 FROM candidate_experiences x JOIN candidate_employments e ON e.id = x.employment_id
				 WHERE x.archived_at IS NULL
				 ORDER BY e.employer COLLATE NOCASE, e.start_date DESC, e.id, x.title COLLATE NOCASE, x.id`,
			).all<{ tags: string }>();
			return Response.json(
				results.map((row) => ({ ...row, tags: JSON.parse(row.tags) })),
				{ headers: { 'Cache-Control': 'private, no-store' } },
			);
		}
		if (path === '/applications') return Response.redirect(new URL('/history', request.url).href, 308);
		if (path === '/' || path === '/history' || path === '/companies' || path === '/experience') return workspacePage();
		if (path === '/api/listings') {
			const { results } = await env.DB.prepare(
				`SELECT l.id,c.name AS company,l.title,l.apply_url,
        coalesce(l.fit_override,l.assessed_fit) AS fit FROM listings l JOIN companies c ON c.id=l.company_id
        WHERE ${queueWhere}
        ORDER BY CASE fit WHEN 'Strong' THEN 1 WHEN 'Good' THEN 2 WHEN 'Stretch' THEN 3 ELSE 4 END,
        c.name COLLATE NOCASE,l.title COLLATE NOCASE,l.id`,
			).all();
			return Response.json(results, { headers: { 'Cache-Control': 'private, no-store' } });
		}
		const match = /^\/listings\/([1-9]\d*)\/?$/.exec(path);
		if (match && (await env.DB.prepare('SELECT id FROM listings WHERE id=?').bind(match[1]).first())) return workspacePage();
		return new Response('Not found', { status: 404 });
	},
} satisfies ExportedHandler<Env>;
