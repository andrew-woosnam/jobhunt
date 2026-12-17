# Approved UX integration plan

The original design review used a local HTML prototype and six reference images. The prototype was reviewed in Chromium at 1440×900, 1280×800 and 390×844.

1. **Visual foundation — complete.** Reused the prototype's CSS, icons and markup in the Worker workspace. Inspected the desktop and mobile renders before workflow refinement.
2. **Application workflow — complete.** Connected Queue to D1. Added smart ordering, combined filters and sorting, a common salary scale, inline answer editing and copying, dated application bookkeeping, automatic progression and persisted undo.
3. **History and screening — complete within the MVP.** Connected History and employer settings to the existing D1 records. Posting availability, dismissal and application lifecycle remain independent. Writes compare the prior record before saving.
4. **Validation and final review — complete on synthetic local data.** Compared renders side by side at the three requested sizes, then separately reviewed the interaction, database and route contracts. Fixed stale drafts surviving a data refresh, deep links masked by saved filters, keyboard detail tabs and automatic progression from a selected row. Verified independent scrolling, pointer and keyboard resizing, mobile navigation, persisted undo, and empty, loading and error states.

## Design and data adaptations

- **Queue.** Verified empty forms get the zero-question indicator. Missing, failed, unsupported or incomplete form evidence gets the unavailable indicator. Unclassified unanswered fields count as remaining work until classified. Routine fields remain accessible in Application. A drafted answer never records a submission.
- **Dates and compensation.** Listing IDs supply a deterministic recently added order because D1 does not store discovery dates. History labels the column Date because no lifecycle update timestamp is stored. Exact recorded dates are accessible in the workspace. The salary traces use a shared linear scale across the loaded dataset, including outliers. One-sided and fixed amounts use endpoint marks. The detail header shows exact stored dollar values, labels missing values as Salary not recorded, and flags invalid bounds for review. The separate JH-068 data repair restored and verified 30 salary ranges in remote D1.
- **Description.** Existing listing notes and employer descriptions appear when available. The original posting link provides access to the full role description because D1 does not store it. The prototype's simulated retrieval control was omitted because retrieval has no running Worker route.
- **Settings.** The prototype's panel edits existing employer decisions, names, careers URLs, descriptions and notes. The prototype's remote, salary-target and preferred-role criteria have no operational Worker store or consumer. The Queue filters for recorded or unavailable salary ranges. JH-012 uses approval to gate board discovery. Company creation and the audit of other manual operations remain JH-062 and JH-064, respectively. Sheets retirement remains JH-065.
- **Routes and data.** The HTML routes, `/applications` redirect, `/api/listings` contract and legacy form POST actions are preserved. The workspace adds `GET /api/workspace` and same-origin `POST /api/workspace/change`. API and HTML records are served with `private, no-store` under the existing Cloudflare Access boundary. The read uses a single D1 batch so form and question evidence comes from one snapshot. The original Queue and History redesign required no schema or automation changes.

## Companies monitoring

The supplied Companies prototype sets the three-column layout, summary filters and inline expansion. The workspace retains its Settings menu and appearance controls. A separate private read at `/api/companies` avoids loading drafts or scanning discovery records on every Queue interaction. It returns a timestamped D1 snapshot. Reopen Companies for a new snapshot. No polling, ATS access or scheduling changes are involved.

- The summary partitions approved employers with enrolled boards into **recently refreshed** and **needs attention**. Each board needs a complete success less than 48 hours old. A failure, incomplete import or interrupted refresh takes precedence. A running claim uses the last success for recency and its expiry only appears in technical details. The clock distinguishes routine waiting from a warning triangle. A checkmark identifies recent success and a circled minus identifies inactive monitoring. Each shape has a text equivalent.
- Start alphabetically. Search narrows the selected filter and enrollment gaps. Global summary counts stay stable. Click **Last board refresh** for newest first or **In queue** for highest first. Missing success times stay last. Multi-board rows use the oldest success, flag missing evidence and lead with the highest-priority exception. Each expanded board shows its own outcome and eligibility. One board can be checked per hourly invocation, so eligibility cannot promise a start time.
- Expand a company with the mouse, Enter or Space for monitoring, Queue links, careers and the existing editor. Per-board timestamps, previous outcomes and historical screening totals sit under **Technical details** to keep the first expansion short. Pending and outdated decisions count as awaiting screening. No status establishes full employer coverage, evaluation or current availability.
- **Approved but not monitored** lists enrollment gaps. **Not monitored** filters to those gaps and **All companies** also includes excluded and unreviewed employers. Approval changes take effect after the guarded save and preserve enrollment.

## Experience Library

The directory groups notes by employment, with the most recent role first within each employer. Select a title to read it. On narrow screens, **Experiences** returns to the filtered directory. The candidate’s labels use equal visual weight because a **Needs detail** entry can contain well-supported claims. Caveats stay above the narrative. Expand **Sources** or **Employment context** for supporting information.

The reader escapes notebook text and recognizes hash headings, paragraphs and flat bulleted or numbered lists. Other markup, including links and HTML, stays literal. The synthetic [fixture](../../jobhunt-web/test/fixtures/experience.sql) includes markup samples, a long technical narrative, a title-only entry and an archived record.

- Choose **Add experience** or **Edit** in the reader. A title and an existing employment are required. Enter one tag per line. Employment management stays outside this workspace.
- **Save** selects the saved note. A search stays in place unless it would hide that note. Editing a search never replaces an open form. **Cancel** and navigation ask before discarding changes. Drafts stay in the open tab and have no autosave.
- **Archive** asks for confirmation. Check **Include archived** to find and read archived notes. **Restore** makes them editable again.
- If another save wins, **View saved version** shows that version above the draft. Copy any text you want to keep before choosing **Load saved version**. Confirming replaces the draft. When a network failure leaves the save unconfirmed, check Experience in another tab before retrying, especially for a new note.

## Evidence and reproduction

- On 2026-12-17, 135 Chromium checks passed with the editor. Reviewed desktop and mobile forms in both themes and the saved-version comparison. Verified the full create, edit, reload, search, archive and restore cycle against local D1. A separate mobile Chromium run created the first note in a second local database with one synthetic employment and verified persistence after reload.
- On 2026-12-17, 118 Chromium checks passed against the local workspace. Reviewed the Experience directory and reader at 1280×800 and 390×844 in light and dark modes, including expanded sources on desktop. Checked horizontal fit down to 320 pixels.
- Companies passed 94 workspace checks in Chromium on 2026-12-16. Compared the collapsed directory with the prototype at 1280×800 and 390×844, checked widths from 320 to 1440, and reviewed mobile technical details in dark mode. The first refresh sort now shows newest successes first. Search, summary filters, keyboard expansion, approval changes, unsaved draft preservation and listing navigation passed on synthetic data.

- After the salary display correction, 48 Chromium checks, 101 Worker tests and three SQLite migration checks passed. Source and test TypeScript checks passed, and the initial `wrangler deploy --dry-run` built the Worker and both static assets.
- The 2026-12-16 Smart priority correction passed 54 Chromium checks, including manual fit overrides, unknown effort, alternative sorts, filters and History ordering. The checks used disposable synthetic local D1 data and verified that Undo restored the historical application with a fresh ID and preserved all other values.
- From `jobhunt-web/` with Node.js 24 or newer, use the commands below. `--persist-to` isolates the preview from the default Wrangler state. Seed once per fresh preview database.

```powershell
npm.cmd ci
npx.cmd wrangler d1 migrations apply jobhunt --local --config wrangler.local.jsonc --persist-to ../.tmp/ux-preview
npx.cmd wrangler d1 execute jobhunt --local --config wrangler.local.jsonc --persist-to ../.tmp/ux-preview --file test/fixtures/ux-preview.sql
npx.cmd wrangler d1 execute jobhunt --local --config wrangler.local.jsonc --persist-to ../.tmp/ux-preview --file test/fixtures/experience.sql
npx.cmd wrangler dev --config wrangler.local.jsonc --persist-to ../.tmp/ux-preview --port 8787
```

Open `http://127.0.0.1:8787/experience` for the notebook or `http://127.0.0.1:8787` for Queue. To regenerate the captures and browser checks, install Playwright and Chromium separately from the app, set `PLAYWRIGHT_MODULE` to the installed Playwright module path if Node cannot resolve it, and run `node jobhunt-web/scripts/verify-ux.cjs` from the repository root while the preview is running.

The Companies fixture uses times relative to seeding. Use a fresh disposable database for visual comparisons. The checked-in SQL fixtures run independently of the original design files. Chromium checks use real local D1 rows for editing, sorting and filtering, then controlled responses for clock-sensitive states and errors. Each complete run creates one synthetic experience and leaves it archived. Set `UX_PREVIEW_URL` if using another local port.

Prototypes, design references, screenshots and generated results stay local. The browser script writes to `docs/ux/verification/` by default. Set `UX_OUTPUT` to change that directory. Reference captures run only when `docs/ux/prototype.html` exists locally. The original fixture generator also needs that prototype and predates the current SQL fixture.

For a later authorized rollout, follow the [backup, migration and deployment sequence](../../README.md#worker-development-and-staged-rollout). Confirm Access covers the Worker and its APIs. Apply 0013 before publishing the new Worker and assets. Smoke test Queue, History, Companies, a direct listing link and both protected reads. Remote state and production behavior remain unverified.
