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
			wrangler: { configPath: "./wrangler.jsonc" },
		}),
	],
});
