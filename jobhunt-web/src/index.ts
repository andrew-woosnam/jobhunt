export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/api/listings") {
      return new Response("Not found", { status: 404 });
    }

    const { results } = await env.DB.prepare(`
      SELECT
        l.id,
        c.name AS company,
        l.title,
        l.apply_url,
        COALESCE(l.fit_override, l.assessed_fit) AS fit
      FROM listings AS l
      JOIN companies AS c ON c.id = l.company_id
      WHERE l.closed_at IS NULL
        AND l.dismissed_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM applications AS a WHERE a.listing_id = l.id
        )
      ORDER BY c.name, l.title, l.id
    `).all();

    return Response.json(results);
  },
} satisfies ExportedHandler<Env>;
