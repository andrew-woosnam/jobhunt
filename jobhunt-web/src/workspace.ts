interface WorkspaceQuestion {
	id: number;
	listing_id: number;
	question: string;
	draft_answer: string | null;
	disposition: string | null;
	type: string | null;
	required: number | null;
	instructions: string | null;
	options: string | null;
}

export const queueWhere = `l.closed_at IS NULL AND l.closed_on IS NULL AND l.dismissed_at IS NULL AND l.dismissed_on IS NULL
  AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id=l.id)`;

export async function workspaceData(db: D1Database) {
	const [listings, questionRows, companies] = await db.batch<Record<string, unknown>>([
		db.prepare(
			`SELECT l.id,l.title,l.apply_url,l.fit_reason,l.notes,l.salary_min,l.salary_max,
      l.closed_at,l.closed_on,l.dismissed_at,l.dismissed_on,l.last_checked_at,l.last_checked_on,
      c.name AS company, c.description AS company_description,
      c.approved, coalesce(l.fit_override,l.assessed_fit) AS fit,
      a.id AS application_id, a.status, a.applied_on,
      f.status AS retrieval_status, f.field_count, f.error AS form_error
      FROM listings l JOIN companies c ON c.id=l.company_id
      LEFT JOIN applications a ON a.listing_id=l.id
      LEFT JOIN application_forms f ON f.listing_id=l.id ORDER BY l.id`,
		),
		db.prepare('SELECT * FROM application_questions ORDER BY listing_id,position,id'),
		db.prepare('SELECT * FROM companies ORDER BY name COLLATE NOCASE,id'),
	]);
	const questions = questionRows.results as unknown as WorkspaceQuestion[];
	const byListing = new Map<number, WorkspaceQuestion[]>();
	for (const question of questions) {
		const group = byListing.get(question.listing_id) ?? [];
		group.push(question);
		byListing.set(question.listing_id, group);
	}
	return {
		listings: listings.results.map((row) => ({
			...row,
			coverage: formCoverage(row, byListing.get(Number(row.id)) ?? []),
		})),
		questions,
		companies: companies.results,
	};
}

export function workspacePage() {
	return new Response(
		`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Job Hunt</title><script src="/theme.js"></script><link rel="stylesheet" href="/app.css"><script src="/companies.js" defer></script><script src="/experience.js" defer></script><script src="/app.js" defer></script></head><body>
    <div class="shell"><header class="top"><div class="brand" id="brand">Job Hunt</div><nav class="nav" aria-label="Main navigation"><button data-nav="queue" class="active">Queue</button><button data-nav="history">History</button><button data-nav="companies">Companies</button><button data-nav="experience">Experience</button></nav><div class="top-end"><div class="dropdown"><button class="icon-button" id="preferences" title="Settings" aria-label="Settings" aria-expanded="false"></button><div id="settings-menu" class="menu" hidden>
      <fieldset id="appearance">
        <legend>Appearance</legend>
        <label><input type="radio" name="theme" value="system" checked>System</label>
        <label><input type="radio" name="theme" value="light">Light</label>
        <label><input type="radio" name="theme" value="dark">Dark</label>
      </fieldset>
      <button id="screening">Screening profile</button>
    </div></div></div></header><main class="main" id="main" aria-busy="true"><div class="empty" role="status">Loading workspace…</div></main></div><div id="toast" class="toast" role="status" hidden></div><div id="modal-root"></div><noscript>JavaScript is required for the application workspace.</noscript></body></html>`,
		{
			headers: {
				'Content-Type': 'text/html; charset=utf-8',
				'Cache-Control': 'private, no-store',
				'Content-Security-Policy':
					"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
			},
		},
	);
}

const fields = {
	question: ['draft_answer'],
	listing: ['closed_at', 'closed_on', 'dismissed_at', 'dismissed_on'],
	application: ['status', 'applied_on'],
	company: ['name', 'careers_url', 'description', 'notes', 'approved'],
} as const;

function validDate(value: unknown, timestamp: boolean) {
	if (value === null) return true;
	if (typeof value !== 'string') return false;
	if (timestamp) return /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
	return /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

// SQLite can reuse deleted row IDs. Use the upper half of the safe integer range for fresh application identities.
export function newApplicationId() {
	const [upper, lower] = crypto.getRandomValues(new Uint32Array(2));
	return 2 ** 52 + (upper & 0xfffff) * 2 ** 32 + lower;
}

export async function workspaceMutation(request: Request, db: D1Database) {
	if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
	if (request.headers.get('Origin') !== new URL(request.url).origin) return new Response('Origin mismatch', { status: 403 });
	if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return new Response('Expected JSON', { status: 415 });
	if (Number(request.headers.get('Content-Length')) > 150000) return new Response('Request too large', { status: 413 });
	let body;
	try {
		const raw = await request.text();
		if (raw.length > 150000) return new Response('Request too large', { status: 413 });
		body = JSON.parse(raw);
	} catch {
		return new Response('Invalid JSON', { status: 400 });
	}
	if (!body || typeof body !== 'object' || Array.isArray(body)) return new Response('Invalid record', { status: 400 });
	const { kind, id, before, after, application_id } = body;
	if (typeof kind !== 'string' || !Object.hasOwn(fields, kind) || !Number.isSafeInteger(id) || id < 1)
		return new Response('Invalid record', { status: 400 });
	if (kind === 'application' && before !== null && (!Number.isSafeInteger(application_id) || application_id < 1))
		return new Response('Application identity required', { status: 400 });
	const keys: readonly string[] = fields[kind as keyof typeof fields];
	const snapshot = (value: unknown) =>
		value !== null &&
		typeof value === 'object' &&
		!Array.isArray(value) &&
		Object.keys(value).length === keys.length &&
		keys.every(
			(k) =>
				Object.hasOwn(value, k) &&
				((value as Record<string, unknown>)[k] === null ||
					typeof (value as Record<string, unknown>)[k] === 'string' ||
					(kind === 'company' && k === 'approved' && [0, 1].includes((value as Record<string, number>)[k]))),
		);
	if (
		(!snapshot(before) && !(kind === 'application' && before === null)) ||
		(!snapshot(after) && !(kind === 'application' && after === null)) ||
		(before === null && after === null)
	)
		return new Response('Invalid snapshot', { status: 400 });
	if (
		kind === 'application' &&
		((after === null && (typeof before.status !== 'string' || !before.status.trim())) ||
			(before !== null && after !== null && before.applied_on !== after.applied_on))
	)
		return new Response('Invalid application transition', { status: 400 });
	if (after) {
		if (keys.some((k) => typeof after[k] === 'string' && after[k].length > 100000)) return new Response('Value too long', { status: 400 });
		if (
			kind === 'application' &&
			(typeof after.status !== 'string' || !after.status.trim() || after.status.length > 100 || !validDate(after.applied_on, false))
		)
			return new Response('Invalid application', { status: 400 });
		if (kind === 'listing' && keys.some((k) => !validDate(after[k], k.endsWith('_at'))))
			return new Response('Invalid date', { status: 400 });
		if (kind === 'company' && (typeof after.name !== 'string' || !after.name.trim() || ![null, 0, 1].includes(after.approved)))
			return new Response('Invalid company', { status: 400 });
		if (
			kind === 'company' &&
			after.careers_url &&
			(!URL.canParse(after.careers_url) || !['https:', 'http:'].includes(new URL(after.careers_url).protocol))
		)
			return new Response('Invalid careers URL', { status: 400 });
	}
	const table = { question: 'application_questions', listing: 'listings', application: 'applications', company: 'companies' }[
		kind as keyof typeof fields
	];
	const identity = kind === 'application' ? 'listing_id' : 'id';
	let statement;
	if (kind === 'application' && before === null) {
		// Undo supplies the removed record's identity and can restore imported records with no application date.
		const restoring = Number.isSafeInteger(application_id) && application_id > 0;
		if (!restoring && (after.status !== 'Applied' || !after.applied_on))
			return new Response('An application date is required', { status: 400 });
		statement = db
			.prepare(
				`INSERT INTO applications(id,listing_id,status,applied_on)
      SELECT ?,id,?,? FROM listings WHERE id=? AND NOT EXISTS (SELECT 1 FROM applications WHERE listing_id=?) RETURNING id,listing_id`,
			)
			.bind(newApplicationId(), after.status, after.applied_on, id, id);
	} else {
		const where = `${identity}=? AND ${keys.map((k) => `${k} IS ?`).join(' AND ')}${kind === 'application' ? ' AND id=?' : ''}`;
		const previous = [id, ...keys.map((k) => before[k]), ...(kind === 'application' ? [application_id] : [])];
		statement =
			after === null
				? db.prepare(`DELETE FROM ${table} WHERE ${where} RETURNING id`).bind(...previous)
				: db
						.prepare(`UPDATE ${table} SET ${keys.map((k) => `${k}=?`).join(',')} WHERE ${where} RETURNING id`)
						.bind(...keys.map((k) => after[k]), ...previous);
	}
	const result = await statement.first();
	return result
		? Response.json({ ok: true, record: result }, { headers: { 'Cache-Control': 'private, no-store' } })
		: new Response('Record changed or no longer exists; reload before saving', { status: 409 });
}

export function formCoverage(row: Record<string, unknown>, questions: WorkspaceQuestion[]) {
	const known =
		row.retrieval_status === 'Retrieved' &&
		Number.isInteger(row.field_count) &&
		row.field_count === questions.length &&
		questions.every((q) => q.type && q.required !== null);
	const writing = questions.filter((q) => q.disposition !== 'Not Needed' || q.draft_answer?.trim());
	const drafted = writing.filter((q) => q.draft_answer?.trim()).length;
	return {
		known,
		drafted: known ? drafted : null,
		total: known ? writing.length : null,
		remaining: known ? writing.length - drafted : null,
	};
}
