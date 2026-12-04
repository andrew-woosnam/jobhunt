interface Listing {
  id: number;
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

function questionsSection(questions: Question[]) {
  const items = questions.map(({ question, draft_answer }) => {
    const label = escapeHtml(question);
    if (!draft_answer?.trim()) return `<details><summary>${label}</summary><p>No draft saved.</p></details>`;
    return `<article><h3>${label}</h3><p class="answer">${escapeHtml(draft_answer)}</p><button type="button">Copy answer</button> <span role="status"></span></article>`;
  });
  return `<section id="questions"><h2>Questions &amp; answers</h2>${items.join("") || "<p>No questions imported.</p>"}</section>`;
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
    ? `<a class="apply" href="${escapeHtml(url.href)}">Apply on company site</a>` : "";
  return new Response(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Job Hunt</title>
<style>
* { box-sizing: border-box }
body { margin:0; background:#f7f8f5; color:#202d26; font:16px/1.55 "Segoe UI",system-ui,sans-serif }
header { background:#183e32; color:white; padding:14px max(5vw,calc((100% - 960px)/2)); font-weight:650 }
main { width:min(90%,960px); margin:40px auto; overflow-wrap:anywhere }
a { color:#19553f; text-underline-offset:4px }
h1 { font:500 clamp(34px,5vw,52px)/1.1 Georgia,serif; max-width:28ch; margin:8px 0 14px }
.company { margin:32px 0 0; color:#526357 }
.apply { display:inline-block; padding:9px 15px; background:#183e32; color:white; border-radius:5px }
section { border-top:1px solid #aab9ae; margin:28px 0; max-width:75ch }
details, article { padding:12px 0; border-bottom:1px solid #dce3dd } summary, button { cursor:pointer } article h3 { font-size:1rem } section p { white-space:pre-wrap }
</style></head><body><header>Job Hunt</header><main><a href="/applications">Applications</a> · <a href="/">← Job queue</a>
<p class="company">${escapeHtml(listing.company)}</p><h1>${title}</h1>
<p>Fit · <strong>${escapeHtml(listing.fit || "Unassessed")}</strong></p>${apply}
${applicationControl(listing)}
<section><h2>Notes</h2><p>${escapeHtml(listing.notes || "No notes yet.")}</p></section>
${questionsSection(questions)}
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
</script></main></body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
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
      const items = results.map(row => `<li><a href="/listings/${row.id}">${escapeHtml(row.title)}</a>
        · ${escapeHtml(row.company)} · ${escapeHtml(row.status || "")} · ${escapeHtml(row.applied_on || "Date unknown")}</li>`);
      return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <title>Applications · Job Hunt</title><style>body{max-width:960px;margin:48px auto;padding:0 5%;background:#f7f8f5;color:#202d26;font:16px/1.6 system-ui}a{color:#19553f}li{padding:8px 0}</style>
        <main><a href="/">Job queue</a><h1>Applications</h1>${items.length ? "<ul>" + items.join("") + "</ul>" : "<p>No applications recorded.</p>"}</main></html>`,
        { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
    }
    if (path === "/api/listings") {
      const { results } = await env.DB.prepare(`
        ${listingFields} ${listingTables}
        WHERE l.closed_at IS NULL AND l.dismissed_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.listing_id = l.id)
        ORDER BY CASE fit WHEN 'Strong' THEN 1 WHEN 'Good' THEN 2 WHEN 'Stretch' THEN 3 ELSE 4 END,
          c.name COLLATE NOCASE, l.title COLLATE NOCASE, l.id
      `).all();
      return Response.json(results);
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

