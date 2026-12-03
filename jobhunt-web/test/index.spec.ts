import { env, exports } from "cloudflare:workers";
import { applyD1Migrations } from "cloudflare:test";
import { beforeAll, describe, it, expect } from "vitest";

beforeAll(async () => {
  await applyD1Migrations(env.DB, (env as Env & {
    TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  }).TEST_MIGRATIONS);
});

describe("listings API", () => {
  it("returns 404 for unknown paths", async () => {
    const response = await exports.default.fetch("https://example.com/");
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
        (id, company_id, title, apply_url, assessed_fit, fit_override, closed_at, dismissed_at)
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
        { id: 5, company: "Example Co", title: "A role", apply_url: "https://example.com/5", fit: "Good" },
        { id: 1, company: "Example Co", title: "B role", apply_url: "https://example.com/1", fit: "Strong" },
      ]);
    } finally {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM applications"),
        env.DB.prepare("DELETE FROM listings"),
        env.DB.prepare("DELETE FROM companies"),
      ]);
    }
  });
});
