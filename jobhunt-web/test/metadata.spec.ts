import { env } from "cloudflare:workers";
import { applyD1Migrations } from "cloudflare:test";
import { beforeAll, it, expect } from "vitest";

beforeAll(async () => {
  await applyD1Migrations(env.DB, (env as Env & {
    TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  }).TEST_MIGRATIONS);
});

it("keeps company approval unknown until explicitly decided and rejects invalid decisions", async () => {
  await env.DB.prepare("INSERT INTO companies (id, name, notes) VALUES (200, 'Synthetic Company', 'Keep this decision context')").run();
  try {
    expect(await env.DB.prepare('SELECT approved, description, notes FROM companies WHERE id = 200').first())
      .toEqual({ approved: null, description: null, notes: 'Keep this decision context' });
    for (const approved of [0, 1, null]) {
      await env.DB.prepare('UPDATE companies SET approved = ?, description = ? WHERE id = 200')
        .bind(approved, 'Synthetic description').run();
    }
    await expect(env.DB.prepare('UPDATE companies SET approved = 2 WHERE id = 200').run()).rejects.toThrow();
    expect(await env.DB.prepare('SELECT approved, description FROM companies WHERE id = 200').first())
      .toEqual({ approved: null, description: 'Synthetic description' });
  } finally {
    await env.DB.prepare('DELETE FROM companies WHERE id = 200').run();
  }
});
