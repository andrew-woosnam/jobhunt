# jobhunt

AI-assisted job discovery and application management, emphasizing reliability, simplicity and resource efficiency.

## Background

Job searching involves a considerable amount of repetitive work: finding relevant openings, researching employers, evaluating fit, tailoring application materials, answering variations of the same questions and tracking correspondence.

Tired of repeating these steps manually, I began automating portions of the process. This gradually evolved into a functional but cobbled-together collection of spreadsheets, documents, scripts, integrations and scheduled AI workflows.

It's considerably better than the manual alternative, but still requires more supervision, coordination and correction than I'd like. I suspect most of this work can be made effectively hands-off, leaving me to focus on reviewing opportunities, making decisions and submitting applications.

This project aims to evolve that existing system into something cohesive, reliable and maintainable. It also serves as a practical exploration of AI-assisted system design.

## Objectives

- Increase application throughput without sacrificing quality.
- Minimize repetitive work and unnecessary human intervention.
- Combine deterministic software with AI where each is most effective.
- Keep operational costs, resource consumption and maintenance overhead low.

This is first and foremost a tool to support my own job search. Its effectiveness matters more than its architectural sophistication.

## Engineering philosophy

- **Pragmatism:** Preserve existing components that work well. Introduce complexity only when justified.
- **Appropriate use of AI:** Use LLMs for research, interpretation, judgment and writing. Use deterministic software for orchestration, validation and state management.
- **Reliability:** Favor incremental, idempotent, testable and recoverable workflows.
- **AI quality:** Ground generated content in verified information, validate structured outputs and empirically evaluate model behavior.
- **Security:** Treat external content as untrusted data. Maintain separation between instructions and retrieved content, minimize agent permissions, and account for prompt injection when designing and testing AI-assisted workflows.
- **Resource efficiency:** Avoid redundant computation, unnecessary inference and idle infrastructure.
- **Human agency:** Automate repetitive work rather than consequential decisions.

## Architecture and transition

Cloudflare Workers and D1 are the intended operational system. The existing Worker supplies the queue, listing details, saved drafts, application bookkeeping, History and approved-board discovery. Legacy Sheets, Apps Script and scheduled ChatGPT workflows remain in use during the transition.

- **The existing Worker and D1** should own scheduling via native Cron Triggers, work selection, orchestration, deterministic processing, validation, persistence, retries and recovery.
- **Replaceable inference** supplies semantic judgment and language generation. Prefer an integration the Worker can call without maintaining scheduled ChatGPT tasks solely for Jobhunt.
- **Google Drive and Gmail:** retain candidate materials and correspondence; favor existing Gmail integration for email evidence where practical.
- **GitHub:** public source, documentation and generic versioned prompts. Private candidate context, credentials and operational data stay outside Git.

**No inference mechanism has been selected.** [JH-092](BACKLOG.md#now) will investigate whether OpenAI’s Sign in with ChatGPT and ChatGPT plan usage can support unattended inference under the existing subscription. This privately hosted, single-user Worker may need separate approval. Eligibility, authentication lifecycle, runtime compatibility, usage limits and unattended execution are unverified. Only officially supported integrations qualify. No additional inference charges or infrastructure upgrades are authorized. Cloudflare Workers AI and MCP Events are other candidates.

The user confirms Cloudflare Access protects the deployed Worker. Browser and API routes rely on that external protection. Same-origin validation and stale-form checks do not authenticate users.

Scheduled ChatGPT with authenticated MCP remains a connectivity fallback. The user reports successful interactive and unattended calls to the [JH-061.1 experiment](docs/mcp-poc.md). The stateless `/mcp` endpoint requires a separate Access application and validates the forwarded JWT on every MCP request. Without the private configuration it stays disabled. Its only tool, `ping`, has no database access.

## Intended workflow

Monitor approved employers’ ATS boards alongside broader job discovery. JH-018 targets a successful refresh every 48 hours per board. Availability verification will reuse the same board fetch (JH-045).

**The immediate goal is automatic Queue population from discovered postings.** The Worker screens titles for obvious mismatches and saves decisions in D1. Retained postings, including uncertain cases, still need evaluation. JH-029, the first planned inference consumer, will assess fit and add suitable postings from approved employers to the Queue. It must persist unsuitable outcomes too, so repeat runs skip them.

Each processor should pick up outstanding eligible work regardless of discovery date. Success means reliable unattended progress and automatic intake when suitable opportunities exist. Some days may yield none. Preparation follows with Worker form retrieval, deterministic routine classification and inference for substantive drafts.

Employer approval, listing suitability, posting availability, preparation and application lifecycle remain independent. History contains every listing outside the active queue, including never-applied closures and dismissals. Posting closure never implies an application outcome. Application submission, withdrawal and ambiguous status changes remain under human control.

### Scheduled Worker execution

The [Worker configuration](jobhunt-web/wrangler.jsonc) defines two hourly [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) in UTC. The [scheduled handler](jobhunt-web/src/index.ts) matches the exact `event.cron` expression and runs only the corresponding processor.

| Expression | Work per invocation | Rollout |
|---|---|---|
| `26 * * * *` | Discovery checks at most one due approved board and inserts up to 12 new postings. | User reports deployment (JH-018). Progress unverified (JH-063). |
| `56 * * * *` | Title screening saves up to 12 decisions without fetching a board. | Verified locally (JH-075). Trigger deployment unconfirmed (JH-076). |

Discovery selects due boards from D1. Screening reads pending and outdated decisions from D1, even when discovery was delayed or failed. The 30-minute offset reduces contention, and either processor can run first. Separate triggers isolate failures and CPU budgets. Reserve them for work that needs this isolation given the [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/) of five triggers per account and 10 ms CPU per Cron invocation.

The handler logs the workflow, status and counts for completed and idle runs. It logs failures and rethrows the error. Internal triggers require no HTTP endpoint or additional Access application. The [backlog](BACKLOG.md#now) tracks live verification.

## Development and deployment

### Worker development and staged rollout

`jobhunt-web/` contains the TypeScript Worker, Wrangler configuration and Vitest tooling. Recorded synthetic migration and integrity checks are local evidence only. Development does not authorize remote migration, automation changes or deployment. See the backlog for consumer migration and cutover criteria, and the journal for historical verification provenance.

The workspace serves Queue at `/`, History at `/history`, Companies at `/companies` and Experience at `/experience`, with direct listing links at `/listings/:id`. The workspace saves and copies drafts, records application dates and lifecycle decisions, and restores reversible changes through Undo. Settings and Companies share the editor for existing employer decisions and metadata. See [the design, preview and verification notes](docs/ux/PLAN.md).

**Companies** shows approved employers with enrolled boards. Select a summary count to filter the directory, or expand **Approved but not monitored** to find enrollment gaps. Open a row for the next eligible check, linked Queue listings and per-board details. Removing approval stops monitoring and preserves enrollment. The read-only `GET /api/companies` snapshot uses one D1 batch and the same active listing predicate as `/api/listings`. Reopen Companies to update the snapshot. Opening the page never contacts an employer.

**Experience** is a private notebook for creating and editing career notes. [Migration 0014](jobhunt-web/migrations/0014_experience_library.sql) keeps historical roles separate from prospective companies. Employment `start_date` and `end_date` preserve ISO year, month or day precision. A missing end date with a known start means ongoing. **Add experience** requires a title and an existing employment. The Worker generates a UUID for new notes and preserves existing IDs. The candidate’s evidence label defaults to **Needs detail**. Neither label establishes independent employer verification. **Include archived** reveals read-only notes that can be restored.

The original `GET /api/experience` returns active notes. Only the Experience workspace requests `GET /api/experience?library=1` for the full directory, including archived notes, modification timestamps and all employment choices. Search runs in memory. The same-origin JSON endpoint `POST /api/experience/change` creates, edits, archives and restores notes. Changes to existing records require the last read `updated_at` and the correct archive state. All writers must advance `updated_at` when changing a note. The Worker returns the directory from the same D1 batch as the change. Responses are private and non-cacheable.

[Preview and editing instructions](docs/ux/PLAN.md#experience-library). Before any separately authorized rollout, verify Access protects `/experience`, `/api/experience` and `/api/experience/change` on all reachable hosts. No candidate materials have been imported.

The workspace follows your system appearance by default using CSS `color-scheme` and `light-dark()`. Choose **Light** or **Dark** under **Settings → Appearance** to override it in this browser. Choose **System** to follow the device again. If browser storage is unavailable, changes last until reload.

**Smart priority** sorts the Queue by Strong, Good, Stretch, then unassessed fit. Manual fit overrides take precedence. Within each fit, ready listings come first, followed by those with the fewest outstanding answers, then those with unknown effort. The Queue derives readiness from retrieved forms and their matching question records. Newer listings (higher IDs) break ties.

`/api/listings` retains its existing response and ordering for active listings. The private workspace uses `GET /api/workspace` for D1 records and `POST /api/workspace/change` for same-origin edits that check the previous values. The legacy apply, close and status form routes remain available. The Worker relies on external Cloudflare Access for authentication.

Migration `0003_company_metadata.sql` adds employer descriptions and nullable approval (unknown, excluded or approved). It does not infer approval from existing records or introduce an eligibility consumer.

Migration `0004_listing_metadata.sql` adds nullable nonnegative salary bounds and `last_checked_at` (ISO 8601 UTC TEXT). The workspace displays recorded ranges and distinguishes missing values from invalid ones. JH-068 recovered and verified missing D1 ranges from the legacy tracker in a one-time repair. JH-029 tracks capture for future listings.

Migrations `0005_application_forms.sql` and `0006_question_metadata.sql` store retrieval outcomes and question type, required flag, instructions and options (JSON-encoded array TEXT when known). `application_forms.field_count` is authoritative; migration `0008_authoritative_field_count.sql` removes the deprecated `listings.retrieved_field_count` and queue coverage reads only the form record. The bounded JH-025 retrieval consumer writes form/question metadata; scheduling and downstream automation integration remain outstanding.

`jobhunt-web/src/form-retrieval.ts` ports the legacy Ashby GraphQL and Greenhouse form adapters. `retrieveForm(url)` returns normalized questions (stable ID, title, type, required flag, HTML description and option objects), or `null` for an unsupported URL. HTTP, network, invalid JSON and malformed form responses reject rather than produce partial questions; duplicate/empty question identities also reject. Ashby hidden/deactivated fields and archived options are excluded; Greenhouse composite fields retain their joined identities/types and combined options. Explicit empty forms return an empty array. The optional request function supports sanitized fixture tests. The adapter is integrated with D1 through the explicit batch function below; form retrieval still awaits a scheduled consumer.

All temporal storage uses ISO 8601 TEXT: `_on` is a calendar date and `_at` a UTC timestamp. Historical date-only evidence must retain date precision. Do not invent source precision; new timestamp writes use UTC with `Z`. Existing applied migration filenames and SQL are retained.

Migration `0007_temporal_precision.sql` moves historical date-only closure, dismissal and check evidence to companion `_on` columns; existing UTC timestamps and application dates are preserved verbatim. Both date and timestamp availability evidence exclude listings from the queue.

Migration 0008 transfers known legacy counts into missing form records as Retrieved without inventing retrieval dates. Existing form records, including failure outcomes, are preserved. Conflicting legacy and authoritative counts abort that migration atomically; reconcile the deprecated evidence explicitly and retry, keeping the authoritative form unchanged unless separately corrected from source evidence. Missing legacy counts do not create forms. The API response shape is unchanged.

From `jobhunt-web/` with Node.js 24 or newer, run `npm ci`, `npx tsc --noEmit`, `npx tsc --noEmit -p test/tsconfig.json` and `npm test -- --run`. The test command runs SQLite upgrade and integrity checks followed by the Worker suite with local D1 bindings. For a synthetic browser preview, apply the migrations and seed the isolated database using the [local preview commands](docs/ux/PLAN.md#evidence-and-reproduction). Use `wrangler.local.jsonc` for the preview. The default `wrangler.jsonc` binds remote D1.

History represents every listing outside the active queue, including applications, closed postings and dismissals. `/applications` redirects to `/history` for existing bookmarks. History keeps posting availability and application status separate, and orders listings by the application date when recorded, otherwise by recorded closure or dismissal. The application date defaults to today in America/Los_Angeles. Mark applied records bookkeeping for an application submitted by the user. Status edits preserve the original application date, and stale edits return 409. To correct an accidental mark after the initial Undo expires, select the listing in History and choose **More actions → Mark as unapplied**. This removes the application status and date and returns open, undismissed postings to Queue. Closed or dismissed postings stay in History. Notes and drafted answers are preserved.

For environments still upgrading through migration 0008, pause traffic and writers while applying the migration and deploying its compatible Worker. Review authentication/access before exposing the mutation routes. Keep backups and operational query output outside this public repository. Applied migrations are tracked by name; never rename or edit them. A failed migration rolls back its own changes; earlier successful migrations remain applied. An old Worker rollback alone is incompatible after column removal.

From `jobhunt-web/`, use Git Bash on Windows. Inspect the target database’s migration ledger before selecting upgrade steps. The user reports production migrations through 0012 are applied. Take a fresh backup before a later rollout if data has changed. Keep its path outside the repository.

**Companies rollout (JH-077/JH-078).** Production status of [0013](jobhunt-web/migrations/0013_discovery_failure_reason.sql) is unconfirmed. Both discovery writes and directory reads require the new column. The nullable addition accepts old writers, but they cannot maintain reasons. Avoid mixing writer versions because an older writer can leave a stale code. With 0012 confirmed, skip both pre-0008 commands below. Review the private export and the entire pending migration list before applying anything. The apply command now includes 0014 on databases through 0013. A rollout limited to 0013 needs a revision containing only migrations through 0013. Verify the new column and an empty foreign key report before deployment. Confirm Access covers `/companies` and `/api/companies`. Check live triggers separately. A full deploy includes the JH-075 screening schedule, so include any trigger change in rollout authorization.

```bash
npx wrangler d1 migrations list jobhunt --remote
backup_file="$(mktemp -u "${TMPDIR:-/tmp}/jobhunt-before-migrations-XXXXXXXX.sql")"
npx wrangler d1 export jobhunt --remote --output "$backup_file"
# Before 0008, only if 0002 and 0005 are applied and the legacy column exists:
npx wrangler d1 execute jobhunt --remote --command "SELECT count(*) AS conflicts FROM listings l JOIN application_forms f ON f.listing_id=l.id WHERE l.retrieved_field_count IS NOT NULL AND l.retrieved_field_count IS NOT f.field_count;"
npx wrangler d1 execute jobhunt --remote --command "SELECT count(*) AS to_transfer FROM listings l WHERE l.retrieved_field_count IS NOT NULL AND NOT EXISTS (SELECT 1 FROM application_forms f WHERE f.listing_id=l.id);"
# Only during a separately authorized maintenance window, after backup review:
npx wrangler d1 migrations apply jobhunt --remote
npx wrangler d1 migrations list jobhunt --remote
npx wrangler d1 execute jobhunt --remote --command "SELECT name FROM pragma_table_info('discovery_boards') WHERE name='last_error_code';"
npx wrangler d1 execute jobhunt --remote --command "PRAGMA foreign_key_check;"
npx wrangler d1 execute jobhunt --remote --command "SELECT name FROM pragma_table_info('listings') WHERE name='retrieved_field_count';"
npx wrangler d1 execute jobhunt --remote --command "SELECT name FROM pragma_table_info('application_forms') WHERE name='field_count';"
npx wrangler d1 execute jobhunt --remote --command "SELECT count(*) AS mismatches FROM application_forms f WHERE f.status='Retrieved' AND (f.field_count IS NULL OR f.field_count != (SELECT count(*) FROM application_questions q WHERE q.listing_id=f.listing_id));"
npm run deploy
```

Use short Wrangler `--command` queries when visible SELECT results are needed. Remote `--file` execution has not displayed those results in the user's environment. The read-only SQL files in `jobhunt-web/sql/` remain query references; execute their individual SELECTs with `--command` for visible duplicate/orphan checks. A successful file execution alone is not evidence of a zero-result verification.

The preflight expects zero conflicting counts; if 0005 has not been applied, no authoritative form records exist yet and the migration performs the transfer itself. After migration, verify no foreign-key violations, duplicate identities, orphan forms or legacy count column. The report also counts mismatched form/question totals as retrieval/import work; coverage remains Unknown for those records. Compare private source-to-target counts and content against the private backfill report separately, then check `/`, `/history`, the `/applications` redirect and representative details. Do not alter application status to resolve retrieval or availability discrepancies. Test migration behavior locally with `npm test -- --run`; it uses synthetic isolated databases and disables remote bindings.

### Legacy components during transition

[`apps-script/`](apps-script/) retains the completed legacy form retrieval and source-only board/availability implementations as migration references. JH-004/JH-037/JH-038 record legacy retrieval and trigger verification; they do not verify Worker replacements. Do not install new Apps Script availability triggers as the target architecture. Existing triggers and useful AI workflows remain until their replacements are verified; modifying or retiring them requires explicit live-operation authorization. Legacy setup/deployment instructions are superseded by the Worker migration plan.

AI workflow instructions are being piloted as version-controlled Markdown in [`prompts/`](prompts/). The existing application drafting task is configured to fetch [`draft-answers.md`](prompts/draft-answers.md) from the default branch on each run and report the file revision. It must stop without writes if retrieval fails. Task scheduling, connections, private tracker configuration and candidate evidence remain outside the public repository. Changes to this prompt require no Apps Script deployment; scheduled execution of the new configuration has not yet been verified.

## Project status and cutover criteria

The D1 form consumer and bounded retry logic are implemented in source. Form retrieval dispatch and the D1 drafting handoff remain open.

The [backlog](BACKLOG.md) records delivery order and acceptance criteria. Cutover requires all necessary automated workflows **and manual operations** to function without Sheets, verified and authorized inference, private candidate-context migration, email reconciliation, verified unattended execution, and final source-to-target delta reconciliation. Preserve decisions, drafts, dates and application history. Verify release provenance and final data reconciliation, then retire Sheets dependencies and obsolete triggers without permanent dual writes. No cutover, deployment or live automation change is implied by documentation or local test completion.

See [JOURNAL.md](JOURNAL.md) for decisions and historical evidence.

### Approved-employer discovery (JH-012/JH-011)

Migration `0010_approved_board_discovery.sql` adds `discovery_boards` and `discovered_postings`. Enroll a board by recording its verified ATS provider (`ashby` or `greenhouse`), board token and company ID. Enrollment is private operational data. The Worker selects only boards whose company has `approved = 1` and rechecks that mapping after the network request.

The [JH-018 scheduler](jobhunt-web/src/discovery.ts) uses [migration 0012](jobhunt-web/migrations/0012_discovery_refresh.sql) and [0013](jobhunt-web/migrations/0013_discovery_failure_reason.sql). New and migrated boards have a null `next_check_at` and are due immediately. Existing `last_attempt_at` values survive the upgrade without implying success. The Worker takes the earliest due `next_check_at` (null first), breaking ties by oldest attempt, provider and board token. An idle event changes no rows and makes no ATS request.

| Stored `last_result` | What happened | Next eligibility |
|---|---|---|
| `success` | Complete snapshot reconciled, including empty or duplicate-only results | 48 hours later |
| `deferred` | Valid snapshot with new postings still outstanding after the 12 inserts | 2 hours later |
| `failed` | Request, validation or database write failed | 6 hours later |

Only a complete reconciliation advances `last_success_at`. The hourly trigger and older due boards can delay the actual check. Each claim updates `last_attempt_at` and sets a unique `attempt_token`. While the token is present, the latest attempt is unfinished, `last_result` describes the previous outcome, and `next_check_at` is the 15-minute lease expiry. A later run can reclaim an expired lease. Only the current claim can save results. Posting inserts and the refresh outcome commit in one [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch).

Migration 0013 adds nullable `last_error_code`. A fenced failure records only a category for a missing board, timeout, rate limit, request failure, unexpected response, processing limit or database write failure. Success and deferral clear the code. Legacy failures show “Reason not recorded.” If recording fails, the unfinished claim can expire without a reported cause.

Companies counts a monitored employer as recently refreshed when every board succeeded less than 48 hours ago and none has a failed, deferred or interrupted latest attempt. An active claim uses the age of the last success while the previous outcome is set aside. All other monitored employers need attention, including boards simply waiting for an hourly run. Complete coverage uses the oldest board success. A board without a success prevents a company-wide success time. Discovery covers enrolled sources only. Historical posting counts and current title decisions do not establish availability, evaluation or Queue inclusion.

The pending inbox retains employer, posting identity, application link, title, location when available and discovery time. Existing listings across queue and history are matched by hosted ATS URL variants or the exact published application link. JH-029 tracks the handoff from evaluation to preparation.

The adapters (JH-072/JH-073) accept Ashby detail, `/apply` and `/application` links under the same board and posting UUID. Greenhouse links must use HTTPS except for the exact CircleCI and Squarespace HTTP templates verified with matching posting IDs. Discovery upgrades those links to HTTPS and checks both versions for duplicates.

A due board costs one public request with a 15-second timeout and normally two D1 calls (claim and batch). A failed batch can require a third call to record the failure. If D1 cannot save the failure, the lease still expires. Source limits are 2 MiB of response bytes and 500 jobs. Oversized, incomplete or inconsistent responses insert no postings. The normalized JSON binding has a separate [D1 limit](https://developers.cloudflare.com/d1/platform/limits/) of 2,000,000 bytes. Measure CPU and row usage during rollout, especially on larger boards. The [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/) include 128 MB per isolate and 50 subrequests per invocation.

Run `npm test -- --run` in `jobhunt-web/` to exercise both Cron expressions with mocked ATS responses and isolated D1. Vitest uses `wrangler.local.jsonc` because the pinned local runtime cannot load the production `fetch_redirect_error` flag.

### Title screening (JH-030)

[Migration 0011](jobhunt-web/migrations/0011_posting_screening.sql) adds `screening_decision`, `exclusion_reason` and `screening_version` to `discovered_postings`. The migration leaves existing postings pending. Incremental discovery inserts new postings with all three fields null. Both retained and excluded postings keep their original identity for deduplication. Changing the stored title clears the outcome. Discovery still skips known identities and does not refresh their titles.

The screening trigger calls [`screenOutstandingPostings(db)`](jobhunt-web/src/title-screening-d1.ts) with its default limit (12, configurable from 1 to 12). An indexed query selects pending rows first, then older rule versions, oldest discovery first within each group. One transactional batch rechecks each identity, title and previous version before writing. The function returns `screened`, `retained` and `excluded` counts for saved decisions. An idle pass performs no writes.

For JH-029, select `WHERE screening_decision = 'retain' AND screening_version = ?` with the exported `SCREENING_VERSION` (currently 1). This establishes title eligibility only. Increment the version when [the title rules](jobhunt-web/src/title-screening.ts) change. Screening leaves listings, fit overrides, applications and drafts untouched.

### One-off initial inventory

Run [bulk-discovery.mjs](jobhunt-web/scripts/bulk-discovery.mjs) from `jobhunt-web/` with Node 24.14 or later. Choose one target. The SQLite file must already exist outside the repository. For `--remote`, the script uses the `jobhunt` DB binding in `wrangler.jsonc` and the existing [Wrangler login](https://developers.cloudflare.com/workers/wrangler/commands/general/#auth-token). With multiple accounts, set `CLOUDFLARE_ACCOUNT_ID` explicitly. Environment variables `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID` and `CLOUDFLARE_API_TOKEN` override the corresponding defaults for the [D1 query API](https://developers.cloudflare.com/api/d1/methods/query/).

```sh
node --test scripts/verify-bulk-discovery.mjs
node scripts/bulk-discovery.mjs --sqlite "/private/path/inventory.sqlite" --dry-run
node scripts/bulk-discovery.mjs --remote --dry-run
```

The tests use synthetic responses. Both preview commands contact each registered, approved ATS board once. Dry-run is the default and makes no database changes. A database at migration 0010 can preview with `schemaReady: false`. After separate write authorization and migration 0011, replace `--dry-run` with `--apply` to fetch a fresh snapshot and insert only new identities. The script never runs migrations. It leaves existing inbox rows (including unscreened rows), tracked listings and board rotation unchanged.

The JSON report counts additions, duplicates, exclusions and retained postings. Exclusions and retained postings partition the additions. Keep reports private because failures identify boards. Each insert rechecks approval, registration and duplicates for up to 50 postings with at most 256 KiB of bound posting JSON. No SQL or snapshot files are generated. A failed board produces a nonzero exit and other boards continue. Earlier batches may already have committed. After a failure or lost response, preview again to reconcile the remaining work before retrying.

### Bounded D1 form retrieval and retries (JH-025/JH-040)

`retrieveOutstandingForms(db, options?)` in `jobhunt-web/src/form-retrieval-d1.ts` is an explicit, locally testable entry point for a subsequent internal scheduled handler. Pass an isolated local D1 binding, optionally a fixture `request` and deterministic `now`. Default `limit` is 1; accepted limits are 1-3. Do not point local experiments at the configured remote binding. No scheduling or HTTP endpoint is installed.

Selection excludes applications, closed/dismissed listings (date or timestamp), valid retrieved forms, unsupported outcomes and failures requiring review. Missing forms and Retrieved records with missing counts, mismatched question totals or missing question type/required evidence are outstanding. Imported null instructions or options are legitimate absent optional content and do not alone trigger retrieval. Order is effective fit then listing ID. This preserves the current active-queue policy; employer approval and suitability gates remain JH-012/JH-029. Migration `0009_form_retries.sql` adds attempt counts, retry state, due timestamps and attempt tokens. Transport failures (including body reads), HTTP 408/425/429 and 5xx receive at most three attempts per repair cycle, spaced 15 minutes after the first and one hour after the second. No sleeps or immediate retry loops are used. An atomic claim rechecks queue membership and the selected URL, then consumes the attempt before network work; interrupted attempts retain a due time, and an interrupted final attempt is Exhausted. Token guards prevent expired attempts from writing over newer results; only persisted outcomes are returned. New checked_at evidence clears checked_on for the superseded retrieval event. Other HTTP failures, malformed/oversized forms, persistence errors and identity conflicts require review; unsupported URLs never retry. Imported legacy Failed records have unknown causes and remain excluded with their original evidence intact until explicitly reviewed, rather than guessing their retryability. Migration 0009 does not classify or automatically requeue them; absence of optional question content is not evidence that a failure was transient.

Use the read-only [`form-retry-report.sql`](jobhunt-web/sql/form-retry-report.sql) for listing identity, outcome, attempt count, due time, sanitized reason and next action, including exhausted and unclassified legacy failures. Review source evidence and the cause before any separately authorized operational reset; there is no automatic reset or new mutation route. Retry state affects retrieval only and never changes application outcomes, fit, employer approval, drafts or manual question dispositions. Successful retrieval clears retry state and due time and resets the attempt count to zero, concluding that repair cycle. A later incomplete Retrieved record starts a fresh cycle, including successful records written by earlier versions with a retained attempt count. Synthetic fixtures cover recovery, exhaustion, due boundaries, terminal outcomes, interrupted claims and stale writers; operational execution and CPU usage remain unverified.

Before fetching, the form becomes Failed with unknown count. Each response is limited to 256 KiB, 200 questions and a 15-second network timeout; redirects fail rather than consume additional subrequests. One transactional D1 batch upserts metadata using `(listing_id, field_id)` and writes the authoritative retrieved count/status. Existing question row IDs, drafts and dispositions survive; obsolete questions are retained and cause Failed/review rather than deletion or false completeness. An aborted batch cannot commit partial questions or a success marker. Database unavailability may reject the invocation; earlier invalidation remains fail-closed. Each listing has a conditional claim and fenced writes; callers should still run bounded serial passes.

Limits verified against Cloudflare documentation on 2026-12-08: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) list 10 ms CPU per free invocation, 50 subrequests, 100,000 requests/day and five Cron Triggers/account. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) list 50 D1 calls/invocation (a batch counts once), 100 bound parameters/statement, 500 MB/database and 5 GB/account. [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) allows five million rows read and 100,000 rows written/day. This implementation uses at most one selection plus five D1 calls and one external fetch per listing (16 D1 calls and three fetches at limit 3), with two fixed-size SQL statements per persistence batch and at most 200 question upserts/listing. Selection scans and indexed writes also consume daily row budgets. These bounds do not prove compliance with 10 ms CPU on real ATS payloads; measure CPU and row usage during a separately authorized rollout before scheduling. No paid resources were added.
