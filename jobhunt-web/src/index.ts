interface Listing {
  id: number;
  retrieved_field_count: number | null;
  status: string | null;
  applied_on: string | null;
  company: string;
  title: string;
  fit: string | null;
  notes: string | null;
  apply_url: string;
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

interface Question {
  question: string;
  draft_answer: string | null;
}

function layout(title: string, applied: boolean, body: string) {
  const nav = (href: string, label: string, current: boolean) =>
    `<a href="${href}"${current ? ' aria-current="page"' : ''}>${label}</a>`;
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${escapeHtml(title)} · Job Hunt</title><link rel="stylesheet" href="/app.css"></head>
    <body><header><nav aria-label="Main"><strong>Job Hunt</strong>${nav("/", "Queue", !applied)}${nav("/applications", "Applications", applied)}</nav></header>
    <main>${body}</main></body></html>`, { headers: { "Content-Type":"text/html; charset=utf-8", "Cache-Control":"private, no-store" } });
}

function questionsSection(questions: Question[]) {
  const drafts = questions.filter(q => q.draft_answer?.trim());
  const other = questions.filter(q => !q.draft_answer?.trim());
  const articles = drafts.map(q => `<article><h3>${escapeHtml(q.question)}</h3><p class="answer">${escapeHtml(q.draft_answer!)}</p><button type="button">Copy answer</button> <span role="status"></span></article>`);
  return `<section id="questions"><h2>Questions &amp; answers</h2>${articles.join("") || "<p>No drafted answers.</p>"}
    ${other.length ? `<details><summary>Other form questions (${other.length})</summary><ol>${other.map(q => "<li>" + escapeHtml(q.question) + "</li>").join("")}</ol></details>` : ""}</section>`;
}

type Coverage = {listing_id: number; ready: number; disposition: string | null};

function draftCell(row: Listing, fields: Coverage[]) {
  const known = row.retrieved_field_count === fields.length && fields.every(f => f.ready || f.disposition);
  const writing = fields.filter(f => f.ready || f.disposition === "Needs Input");
  const ready = writing.filter(f => f.ready).length;
  const label = !known ? "Unknown" : writing.length ? `${ready}/${writing.length}` : "No drafts needed";
  const dots = known && writing.length <= 6 ? writing.map(f => `<i aria-hidden="true" class="dot${f.ready ? " filled" : ""}"></i>`).join("") : "";
  const description = known && writing.length ? `${ready} of ${writing.length} answers drafted` : label;
  return `<a class="drafts" href="/listings/${row.id}#questions" aria-label="${description}">${dots}<span>${label}</span></a>`;
}

function listPage(rows: Listing[], applied: boolean, coverage = new Map<number,Coverage[]>()) {
  const title = applied ? "Applications" : "Job queue";
  const headers = ["Role","Company",...(applied ? ["Status","Date applied"] : ["Drafts","Fit"])];
  const items = rows.map(row => `<tr><td><a href="/listings/${row.id}">${escapeHtml(row.title)}</a></td><td>${escapeHtml(row.company)}</td>
    <td>${applied ? escapeHtml(row.status || "") : draftCell(row,coverage.get(row.id) || [])}</td>
    <td>${escapeHtml(applied ? row.applied_on || "Date unknown" : row.fit || "Unassessed")}</td></tr>`);
  return layout(title, applied, `<h1>${title}</h1><p class="count">${rows.length} ${applied ? "application" : "open listing"}${rows.length === 1 ? "" : "s"}</p>
    ${rows.length ? `<table><thead><tr>${headers.map(h => '<th scope="col">' + h + '</th>').join("")}</tr></thead><tbody>${items.join("")}</tbody></table>` : ""}`);
}

function applicationControl(listing: Listing) {
  if (listing.status) {
    return `<p>Application status: <strong>${escapeHtml(listing.status)}</strong></p>
      <p>Applied on: ${escapeHtml(listing.applied_on || "Unknown")}</p>`;
  }
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
  return `<details><summary>Mark applied</summary>
    <form method="post" action="/listings/${listing.id}/apply">
    <label>Application date <input type="date" name="applied_on" value="${today}" required></label>
    <button type="submit">Confirm applied</button></form></details>`;
}

async function recordApplication(request: Request, db: D1Database, id: string) {
  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    return new Response("Origin mismatch", { status: 403 });
  }
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/x-www-form-urlencoded") {
    return new Response("Expected a form", { status: 415 });
  }
  const date = new URLSearchParams(await request.text()).get("applied_on") || "";
  const parsed = new Date(date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date) {
    return new Response("Enter a valid application date", { status: 400 });
  }
  const exists = await db.prepare("SELECT id FROM listings WHERE id = ?").bind(id).first();
  if (!exists) return new Response("Listing not found", { status: 404 });
  await db.prepare(`INSERT INTO applications(listing_id, applied_on, status)
    VALUES (?, ?, 'Applied') ON CONFLICT(listing_id) DO NOTHING`).bind(id, date).run();
  return Response.redirect(new URL("/listings/" + id, request.url).href, 303);
}

function detailPage(listing: Listing, questions: Question[]) {
  const title = escapeHtml(listing.title);
  const url = URL.canParse(listing.apply_url) ? new URL(listing.apply_url) : null;
  const apply = url && ["https:", "http:"].includes(url.protocol)
    ? `<a class="button" href="${escapeHtml(url.href)}">${listing.status ? "View posting" : "Apply on company site"}</a>` : "";
  const applied = Boolean(listing.status);
  return layout(listing.title, applied, `<a href="${applied ? "/applications" : "/"}">← Back to ${applied ? "applications" : "queue"}</a>
    <p class="company">${escapeHtml(listing.company)}</p><h1>${title}</h1><p>Fit · <strong>${escapeHtml(listing.fit || "Unassessed")}</strong></p>
    ${applied ? applicationControl(listing) : ""}<div class="actions">${apply}${applied ? "" : applicationControl(listing)}</div>
    <section><h2>Notes</h2><p class="notes">${escapeHtml(listing.notes || "No notes yet.")}</p></section>${questionsSection(questions)}
<script>
document.querySelector('#questions').addEventListener('click', async event => {
  if (event.target.tagName !== 'BUTTON') return;
  const article = event.target.closest('article');
  const status = article.querySelector('[role=status]');
  try {
    await navigator.clipboard.writeText(article.querySelector('.answer').textContent);
    status.textContent = 'Copied';
  } catch {
    status.textContent = 'Select the answer and copy it manually.';
  }
});
</script>`);
}

const listingFields = `SELECT l.id, c.name AS company, l.title, l.apply_url,
  COALESCE(l.fit_override, l.assessed_fit) AS fit`;
const listingTables = "FROM listings l JOIN companies c ON c.id = l.company_id";

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const action = /^\/listings\/([1-9]\d*)\/apply$/.exec(path);
    if (action) {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
      return recordApplication(request, env.DB, action[1]);
    }
    if (path === "/applications") {
      const { results } = await env.DB.prepare(`
        ${listingFields}, a.status, a.applied_on ${listingTables}
        JOIN applications a ON a.listing_id = l.id
        ORDER BY a.applied_on DESC, a.id DESC`).all<Listing>();
      return listPage(results, true);
    }
    if (path === "/" || path === "/api/listings") {
      const { results } = await env.DB.prepare(`
        ${listingFields}${path === "/" ? ", l.retrieved_field_count" : ""} ${listingTables}
        WHERE l.closed_at IS NULL AND l.dismissed_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id = l.id)
        ORDER BY CASE fit WHEN 'Strong' THEN 1 WHEN 'Good' THEN 2 WHEN 'Stretch' THEN 3 ELSE 4 END,
          c.name COLLATE NOCASE, l.title COLLATE NOCASE, l.id
      `).all<Listing>();
      if (path === "/api/listings") return Response.json(results);
      const coverage = new Map<number,Coverage[]>();
      const { results: fields } = await env.DB.prepare(`
        SELECT q.listing_id, length(trim(coalesce(q.draft_answer,''))) > 0 AS ready, q.disposition
        FROM application_questions q JOIN listings l ON l.id=q.listing_id
        WHERE l.closed_at IS NULL AND l.dismissed_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id=l.id)
        ORDER BY q.listing_id,q.position,q.id`).all<Coverage>();
      for (const f of fields) {
        if (!coverage.has(f.listing_id)) coverage.set(f.listing_id, []);
        coverage.get(f.listing_id)!.push(f);
      }
      return listPage(results, false, coverage);
    }
    const match = /^\/listings\/([1-9]\d*)\/?$/.exec(path);
    if (match) {
      const listing = await env.DB.prepare(`${listingFields}, l.notes, a.status, a.applied_on ${listingTables} LEFT JOIN applications a ON a.listing_id = l.id WHERE l.id = ?`)
        .bind(match[1]).first<Listing>();
      if (listing) {
        const { results } = await env.DB.prepare(
          "SELECT question, draft_answer FROM application_questions WHERE listing_id = ? ORDER BY position, id"
        ).bind(match[1]).all<Question>();
        return detailPage(listing, results);
      }
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

