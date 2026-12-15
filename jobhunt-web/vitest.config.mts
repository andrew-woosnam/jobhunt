import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { readFileSync } from "node:fs";

const readQueries = (name: string) => readFileSync(new URL(`./sql/${name}.sql`, import.meta.url), "utf8")
	.replace(/--[^\n]*/g, "").split(";").map(query => query.trim()).filter(Boolean);

export default defineConfig({
	plugins: [
		cloudflareTest({
			remoteBindings: false,
			miniflare: {
				bindings: {
					TEST_MIGRATIONS: await readD1Migrations("./migrations"),
					TEST_PREFLIGHT_QUERIES: readQueries("preflight-field-count"),
					TEST_INTEGRITY_QUERIES: readQueries("verify-integrity"),
					TEST_SALARY_REPAIR: readQueries("repair-missing-salary")[0],
				},
			},
			// Pinned workerd 2026-11-29 predates fetch_redirect_error. Board requests are mocked.
			wrangler: { configPath: "./wrangler.local.jsonc" },
		}),
	],
});
