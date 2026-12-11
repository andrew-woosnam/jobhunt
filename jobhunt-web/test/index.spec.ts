import { env, exports } from "cloudflare:workers";
import { applyD1Migrations } from "cloudflare:test";
import { beforeAll, describe, it, expect } from "vitest";

beforeAll(async () => {
  await applyD1Migrations(env.DB, (env as Env & {
    TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  }).TEST_MIGRATIONS);
});

describe("listings API", () => {
  it("records a human-confirmed application once and rejects invalid requests", async () => {
    const submit = (date: string, origin = 'https://example.com') => exports.default.fetch('https://example.com/listings/90/apply', {
      method: 'POST', redirect: 'manual', headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ applied_on: date }),
    });
    await env.DB.batch([
      env.DB.prepare("INSERT INTO companies (id, name) VALUES (90, 'Synthetic Employer')"),
      env.DB.prepare("INSERT INTO listings (id, company_id, title, apply_url) VALUES (90, 90, 'Example Role', 'https://example.com/apply')"),
    ]);
    try {
      expect((await exports.default.fetch('https://example.com/listings/90/apply')).status).toBe(405);
      expect((await submit('2026-12-03', 'https://other.example')).status).toBe(403);
      expect((await submit('2026-02-30')).status).toBe(400);
      const response = await submit('2026-12-03');
      expect(response.status).toBe(303);
      expect(response.headers.get('location')).toBe('https://example.com/listings/90');
      await submit('2026-12-02');
      expect(await env.DB.prepare('SELECT applied_on, status FROM applications WHERE listing_id = 90').all()).toMatchObject({
        results: [{ applied_on: '2026-12-03', status: 'Applied' }],
      });
      const queue = await exports.default.fetch('https://example.com/api/listings');
      expect(await queue.json()).toEqual([]);
      const applications = await exports.default.fetch('https://example.com/history');
      expect(await applications.text()).toContain('id="main"');
      expect(await (await exports.default.fetch('https://example.com/api/workspace')).json()).toMatchObject({listings:[{id:90,title:'Example Role',status:'Applied'}]});
      const detail = await exports.default.fetch('https://example.com/listings/90');
      const html = await detail.text();
      expect(html).toContain('src="/app.js"');
      expect(html).not.toContain('Confirm applied');
    } finally {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM applications WHERE listing_id = 90'),
        env.DB.prepare('DELETE FROM listings WHERE id = 90'),
        env.DB.prepare('DELETE FROM companies WHERE id = 90'),
      ]);
    }
  });
  it("returns 404 for unknown paths", async () => {
    const response = await exports.default.fetch("https://example.com/unknown");
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Not found");
  });

  it("returns an empty queue before listings exist", async () => {
    const response = await exports.default.fetch("https://example.com/api/listings");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
  });

  it("excludes closed, dismissed and applied listings and preserves fit overrides", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO companies (id, name) VALUES (1, 'Example Co')"),
      env.DB.prepare(`INSERT INTO listings
        (id, company_id, title, apply_url, assessed_fit, fit_override, closed_on, dismissed_on)
        VALUES
        (1, 1, 'B role', 'https://example.com/1', 'Good', 'Strong', NULL, NULL),
        (2, 1, 'Closed', 'https://example.com/2', NULL, NULL, '2026-12-03', NULL),
        (3, 1, 'Dismissed', 'https://example.com/3', NULL, NULL, NULL, '2026-12-03'),
        (4, 1, 'Applied', 'https://example.com/4', NULL, NULL, NULL, NULL),
        (5, 1, 'A role', 'https://example.com/5', 'Good', NULL, NULL, NULL)`),
      env.DB.prepare("INSERT INTO applications (listing_id, status) VALUES (4, 'Applied')"),
    ]);
    try {
      const response = await exports.default.fetch("https://example.com/api/listings");
      expect(response.headers.get("content-type")).toContain("application/json");
      expect(await response.json()).toEqual([
        { id: 1, company: "Example Co", title: "B role", apply_url: "https://example.com/1", fit: "Strong" },
        { id: 5, company: "Example Co", title: "A role", apply_url: "https://example.com/5", fit: "Good" },
      ]);
    } finally {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM applications"),
        env.DB.prepare("DELETE FROM listings"),
        env.DB.prepare("DELETE FROM companies"),
      ]);
    }
  });

  it('serves the workspace shell on existing listing URLs without embedding private records', async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO companies(id,name) VALUES(1,'Synthetic Company')"),
      env.DB.prepare("INSERT INTO listings(id,company_id,title,apply_url,notes) VALUES(1,1,?,?,?)").bind('<script>alert(1)</script>','javascript:alert(1)','Synthetic note'),
    ]);
    try {
      const response=await exports.default.fetch('https://example.com/listings/1/');
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      const html=await response.text();
      expect(html).toContain('src="/app.js"');
      expect(html).not.toContain('<script>alert(1)</script>');
      expect(html).not.toContain('Synthetic note');
      const data=await exports.default.fetch('https://example.com/api/workspace');
      expect(data.headers.get('cache-control')).toBe('private, no-store');
      expect(await data.json()).toMatchObject({listings:[{id:1,title:'<script>alert(1)</script>',notes:'Synthetic note'}]});
      expect((await exports.default.fetch('https://example.com/listings/999')).status).toBe(404);
      expect((await exports.default.fetch('https://example.com/listings/invalid')).status).toBe(404);
    } finally {
      await env.DB.prepare('DELETE FROM listings').run();
      await env.DB.prepare('DELETE FROM companies').run();
    }
  });
});
