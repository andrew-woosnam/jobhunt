import { z } from 'zod';

const headers = { 'Cache-Control': 'private, no-store' };
const error = (message: string, status: number) => Response.json({ error: message }, { status, headers });
const fields = {
	title: z.string().trim().min(1),
	employment_id: z.int(),
	summary: z.string(),
	details: z.string(),
	caveats: z.string(),
	sources: z.string(),
	tags: z.array(z.string().refine(tag => tag.trim().length > 0)),
	status: z.enum(['verified', 'needs-detail']),
};
const version = { id: z.string().min(1), updated_at: z.iso.datetime() };
const changeSchema = z.discriminatedUnion('action', [
	z.strictObject({
		action: z.literal('create'),
		fields: z.strictObject({
			title: fields.title, employment_id: fields.employment_id,
			summary: fields.summary.default(''), details: fields.details.default(''), caveats: fields.caveats.default(''),
			sources: fields.sources.default(''), tags: fields.tags.default([]), status: fields.status.default('needs-detail'),
		}),
	}),
	z.strictObject({ action: z.literal('edit'), ...version, fields: z.strictObject(fields) }),
	z.strictObject({ action: z.enum(['archive', 'restore']), ...version }),
]);

function notes(db: D1Database, library: boolean) {
	return db.prepare(
		`SELECT x.id, x.employment_id, x.title, x.summary, x.details, x.tags, x.caveats, x.status, x.sources,
		        e.employer, e.role, e.start_date, e.end_date, e.context ${library ? ', x.updated_at, x.archived_at' : ''}
		 FROM candidate_experiences x JOIN candidate_employments e ON e.id = x.employment_id
		 ${library ? '' : 'WHERE x.archived_at IS NULL'}
		 ORDER BY e.employer COLLATE NOCASE, e.start_date DESC, e.id, x.title COLLATE NOCASE, x.id`,
	);
}

function decode(rows: Record<string, unknown>[]) {
	return rows.map(row => ({ ...row, tags: JSON.parse(row.tags as string) }));
}

// Return the directory and the complete role picker from the same snapshot as any write.
async function library(db: D1Database, write?: D1PreparedStatement) {
	const statements = [
		notes(db, true),
		db.prepare('SELECT id, employer, role, start_date, end_date FROM candidate_employments ORDER BY employer COLLATE NOCASE, start_date DESC, id'),
	];
	if (write) statements.unshift(write);
	const results = await db.batch<Record<string, unknown>>(statements);
	const id = write ? results.shift()!.results[0]?.id : undefined;
	const [records, employments] = results;
	return { id, records: records.results, employments: employments.results };
}

export async function readExperience(request: Request, db: D1Database) {
	if (new URL(request.url).searchParams.get('library') !== '1') {
		return Response.json(decode((await notes(db, false).all()).results), { headers });
	}
	const { records, employments } = await library(db);
	return Response.json({ records: decode(records), employments }, { headers });
}

function mutation(db: D1Database, change: z.infer<typeof changeSchema>) {
	// A successful compare-and-set must advance the token even within one millisecond.
	const now = change.action === 'create' ? Date.now() : Math.max(Date.now(), Date.parse(change.updated_at) + 1);
	const timestamp = new Date(now).toISOString();
	if ('fields' in change) {
		const f = change.fields;
		const values = [f.title, f.summary, f.details, JSON.stringify(f.tags), f.caveats, f.status, f.sources];
		if (change.action === 'create') {
			return db.prepare(
				`INSERT INTO candidate_experiences(id, employment_id, title, summary, details, tags, caveats, status, sources, created_at, updated_at)
				 SELECT ?, id, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM candidate_employments WHERE id=? RETURNING id`,
			).bind(crypto.randomUUID(), ...values, timestamp, timestamp, f.employment_id);
		}
		return db.prepare(
			`UPDATE candidate_experiences SET title=?, summary=?, details=?, tags=?, caveats=?, status=?, sources=?, employment_id=?, updated_at=?
			 WHERE id=? AND updated_at=? AND archived_at IS NULL AND EXISTS (SELECT 1 FROM candidate_employments WHERE id=?) RETURNING id`,
		).bind(...values, f.employment_id, timestamp, change.id, change.updated_at, f.employment_id);
	}
	const archive = change.action === 'archive';
	return db.prepare(
		`UPDATE candidate_experiences SET archived_at=?, updated_at=?
		 WHERE id=? AND updated_at=? AND archived_at IS ${archive ? '' : 'NOT'} NULL RETURNING id`,
	).bind(archive ? timestamp : null, timestamp, change.id, change.updated_at);
}

export async function changeExperience(request: Request, db: D1Database) {
	if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
	if (request.headers.get('Origin') !== new URL(request.url).origin) return error('Origin mismatch.', 403);
	if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return error('Expected JSON.', 415);
	if (Number(request.headers.get('Content-Length')) > 150000) return error('Experience too large.', 413);
	let body: unknown;
	try {
		const raw = await request.text();
		if (raw.length > 150000) return error('Experience too large.', 413);
		body = JSON.parse(raw);
	} catch {
		return error('Invalid JSON.', 400);
	}
	const parsed = changeSchema.safeParse(body);
	if (!parsed.success) return error('Check the title, employment, tags and evidence status.', 400);
	const change = parsed.data;
	try {
		const { id, records, employments } = await library(db, mutation(db, change));
		if (id) return Response.json({ id, records: decode(records), employments }, { headers, status: change.action === 'create' ? 201 : 200 });
		if ('fields' in change && !employments.some(e => e.id === change.fields.employment_id)) return error('Choose an existing employment.', 400);
		if ('id' in change && !records.some(row => row.id === change.id)) return error('Experience not found.', 404);
		return Response.json({ error: 'This experience has changed.', records: decode(records), employments }, { status: 409, headers });
	} catch {
		return error('Could not confirm the change. Check the library before retrying.', 500);
	}
}
