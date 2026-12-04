interface Listing {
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
</style></head><body><header>Job Hunt</header><main><a href="/">← Job queue</a>
<p class="company">${escapeHtml(listing.company)}</p><h1>${title}</h1>
<p>Fit · <strong>${escapeHtml(listing.fit || "Unassessed")}</strong></p>${apply}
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
      const listing = await env.DB.prepare(`${listingFields}, l.notes ${listingTables} WHERE l.id = ?`)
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

