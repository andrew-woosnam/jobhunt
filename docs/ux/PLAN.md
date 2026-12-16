# Approved UX integration plan

The approved design is `prototype.html` and the six supplied images in `references/`. Read the prototype and inspected all supplied images before production edits. Rendered and interacted with the prototype in Chromium at 1440×900, 1280×800 and 390×844.

1. **Visual foundation — complete.** Reused the prototype's CSS, icons and markup in the Worker workspace. Inspected the desktop and mobile renders before workflow refinement.
2. **Application workflow — complete.** Connected Queue to D1. Added smart ordering, combined filters and sorting, a common salary scale, inline answer editing and copying, dated application bookkeeping, automatic progression and persisted undo.
3. **History and screening — complete within the MVP.** Connected History and employer settings to the existing D1 records. Posting availability, dismissal and application lifecycle remain independent. Writes compare the prior record before saving.
4. **Validation and final review — complete on synthetic local data.** Compared renders side by side at the three requested sizes, then separately reviewed the interaction, database and route contracts. Fixed stale drafts surviving a data refresh, deep links masked by saved filters, keyboard detail tabs and automatic progression from a selected row. Verified independent scrolling, pointer and keyboard resizing, mobile navigation, persisted undo, and empty, loading and error states.

## Design and data adaptations

- **Queue.** Verified empty forms get the zero-question indicator. Missing, failed, unsupported or incomplete form evidence gets the unavailable indicator. Unclassified unanswered fields count as remaining work until classified. Routine fields remain accessible in Application. A drafted answer never records a submission.
- **Dates and compensation.** Listing IDs supply a deterministic recently added order because D1 does not store discovery dates. History labels the column Date because no lifecycle update timestamp is stored. Exact recorded dates are accessible in the workspace. The salary traces use a shared linear scale across the loaded dataset, including outliers. One-sided and fixed amounts use endpoint marks. The detail header shows exact stored dollar values, labels missing values as Salary not recorded, and flags invalid bounds for review. The separate JH-068 data repair restored and verified 30 salary ranges in remote D1.
- **Description.** Existing listing notes and employer descriptions appear when available. The original posting link provides access to the full role description because D1 does not store it. The prototype's simulated retrieval control was omitted because retrieval has no running Worker route.
- **Settings.** The prototype's panel edits existing employer decisions, names, careers URLs, descriptions and notes. The prototype's remote, salary-target and preferred-role criteria have no operational Worker store or consumer. The Queue filters for recorded or unavailable salary ranges. Approval gating and verification remain JH-012. Company creation and the audit of other manual operations remain JH-062 and JH-064, respectively. Sheets retirement remains JH-065.
- **Routes and data.** The HTML routes, `/applications` redirect, `/api/listings` contract and legacy form POST actions are preserved. The workspace adds `GET /api/workspace` and same-origin `POST /api/workspace/change`. API and HTML records are served with `private, no-store` under the existing Cloudflare Access boundary. The read uses a single D1 batch so form and question evidence comes from one snapshot. No schema changes, runtime dependencies, automation edits or production operations were needed for this redesign.

## Evidence and reproduction

- After the salary display correction, 48 Chromium checks, 101 Worker tests and three SQLite migration checks passed. Source and test TypeScript checks passed, and the initial `wrangler deploy --dry-run` built the Worker and both static assets.
- The 2026-12-16 Smart priority correction passed [54 Chromium checks](verification/functional-results.json), including manual fit overrides, unknown effort, alternative sorts, filters and History ordering. The checks used disposable synthetic local D1 data and verified that Undo restored the historical application with a fresh ID and preserved all other values. The [side-by-side comparisons](verification/README.md) show the earlier design review.
- From `jobhunt-web/` with Node.js 24 or newer, use the commands below. `--persist-to` isolates the preview from the default Wrangler state. Seed once per fresh preview database.

```powershell
npm.cmd ci
npx.cmd wrangler d1 migrations apply jobhunt --local --config wrangler.local.jsonc --persist-to ../.tmp/ux-preview
npx.cmd wrangler d1 execute jobhunt --local --config wrangler.local.jsonc --persist-to ../.tmp/ux-preview --file test/fixtures/ux-preview.sql
npx.cmd wrangler dev --config wrangler.local.jsonc --persist-to ../.tmp/ux-preview --port 8787
```

Open `http://127.0.0.1:8787`. To regenerate the captures and browser checks, install Playwright and Chromium separately from the app, set `PLAYWRIGHT_MODULE` to the installed Playwright module path if Node cannot resolve it, and run `node jobhunt-web/scripts/verify-ux.cjs` from the repository root while the preview is running.

For a later authorized rollout, confirm the configured remote D1 binding and Cloudflare Access coverage for the Worker and its API routes. Verify migrations `0001` through `0009` are applied. If any are outstanding, follow the backup, preflight, migration and integrity checks in the [staged rollout instructions](../../README.md#worker-development-and-staged-rollout) before using `npm run deploy` from `jobhunt-web/`. After deployment, smoke test Queue, History, a direct listing link, and the protected workspace endpoint. The redesign adds no migration. Remote migration state and production behavior were not verified in this work.
