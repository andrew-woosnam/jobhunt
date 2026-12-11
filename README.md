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

Cloudflare Workers and D1 are the intended operational system. The existing Worker supplies the queue, listing details, saved drafts, application bookkeeping and History. Deterministic automation consumers and final cutover remain outstanding; the legacy Sheets, Apps Script and scheduled ChatGPT workflows have not been retired. D1 backfill is not evidence that automation has switched to D1.

- **Existing Worker and D1:** target shared state, interface and deterministic incremental processing, using native Cron Triggers.
- **Scheduled ChatGPT:** employer research, nuanced listing evaluation and substantive answer drafting. Authenticated scheduled access to the Worker must first be proved (JH-061).
- **Google Drive and Gmail:** retain candidate materials and correspondence; favor existing Gmail integration for email evidence where practical.
- **GitHub:** public source, documentation and generic versioned prompts. Private candidate context, credentials and operational data stay outside Git.

The user verified remote D1 inventory on 2026-12-08: 65 companies, 49 listings, 23 applications, 34 application forms and 338 application questions. They verified zero foreign-key violations, missing question metadata, form/question count mismatches or orphan questions, completed a remote backup, and found zero conflicting legacy counts or counts requiring transfer in the JH-059 preflight. These are user-verified operational results, not independently executed tests in this documentation reconciliation. On December 11, a read-only check confirmed migrations 0007, 0008 and 0009 in the production D1 ledger. JH-069 records the December 10 Worker deployment and signed-in History check. JH-071 tracks reconciliation with GitHub.

The user confirms Cloudflare Access protects the existing deployed Worker. This is external protection; application-level identity/authorization is not implemented. Same-origin validation and stale-form checks are not authentication. Every externally accessible route must remain protected by Access or appropriately scoped machine authentication; scheduled ChatGPT connectivity is a separate verification requirement.

## Intended workflow

Approved-employer ATS ingestion (JH-012/JH-011) is implemented in source. The next operational steps are board enrollment, Worker rollout and native scheduling (JH-067), followed by observation of unattended runs (JH-063). Availability verification reuses the same board fetch (JH-045). Scheduled ChatGPT connectivity can be proved in parallel (JH-061).

At runtime, discovery begins with human-approved employers. Newly ingested postings await filtering and fit evaluation before automated preparation. The Worker retrieves forms and classifies routine questions, then scheduled ChatGPT drafts substantive answers. Downstream runs pick up outstanding D1 work independently. The backlog tracks implementation and operational verification for each step.

Employer approval, listing suitability, posting availability, preparation and application lifecycle remain independent. History contains every listing outside the active queue, including never-applied closures and dismissals. Posting closure never implies an application outcome. Application submission, withdrawal and ambiguous status changes remain under human control.

Use ordinary code for deterministic operations and minimize recurring LLM involvement. Prefer the existing Worker, native Cron Triggers and D1; internal scheduled handlers need no external HTTP endpoint or separate Access application. Before implementing bulk operations, verify current Cloudflare free-tier CPU, subrequest, D1 and scheduling limits and size bounded incremental batches accordingly. Do not add Workers, Queues, Durable Objects, paid LLM APIs or orchestration frameworks without demonstrated need. Maintain a single operational source of truth; transitional reconciliation must not become permanent dual writes.

## Development and deployment

### Worker development and staged rollout

`jobhunt-web/` contains the TypeScript Worker, Wrangler configuration and Vitest tooling. Recorded synthetic migration and integrity checks are local evidence only. Development does not authorize remote migration, automation changes or deployment. See the backlog for consumer migration and cutover criteria, and the journal for historical verification provenance.

The initial D1 migration defines companies, listings, applications and application questions. `/api/listings` returns listing IDs, company names, titles, apply URLs and effective fit (manual override before assessed fit), excluding closed, dismissed and applied listings. The Worker renders `/`, `/history` and listing details with shared navigation and `public/app.css`. The queue includes draft coverage; migration `0002_draft_coverage.sql` adds retrieved field counts and question dispositions. Coverage is Unknown unless the authoritative form status is Retrieved, its field count matches saved questions and every question has a draft or disposition; otherwise it counts drafts against questions with drafts or Needs Input, or shows No drafts needed. Apply all committed migrations to an isolated local database before testing manually. Paths without a matching asset or route return 404. Application-level authentication and automated legacy reconciliation are not implemented; external Access protection is user-confirmed.

Migration `0003_company_metadata.sql` adds employer descriptions and nullable approval (unknown, excluded or approved). It does not infer approval from existing records or introduce an eligibility consumer.

Migration `0004_listing_metadata.sql` adds nullable nonnegative salary bounds and `last_checked_at` (ISO 8601 UTC TEXT). Filtering and availability automation are not introduced by this schema change.

Migrations `0005_application_forms.sql` and `0006_question_metadata.sql` store retrieval outcomes and question type, required flag, instructions and options (JSON-encoded array TEXT when known). `application_forms.field_count` is authoritative; migration `0008_authoritative_field_count.sql` removes the deprecated `listings.retrieved_field_count` and queue coverage reads only the form record. The bounded JH-025 retrieval consumer writes form/question metadata; scheduling and downstream automation integration remain outstanding.

`jobhunt-web/src/form-retrieval.ts` ports the legacy Ashby GraphQL and Greenhouse form adapters. `retrieveForm(url)` returns normalized questions (stable ID, title, type, required flag, HTML description and option objects), or `null` for an unsupported URL. HTTP, network, invalid JSON and malformed form responses reject rather than produce partial questions; duplicate/empty question identities also reject. Ashby hidden/deactivated fields and archived options are excluded; Greenhouse composite fields retain their joined identities/types and combined options. Explicit empty forms return an empty array. The optional request function supports sanitized fixture tests. The adapter is integrated with D1 through the explicit batch function below; form retrieval still awaits a scheduled consumer.

All temporal storage uses ISO 8601 TEXT: `_on` is a calendar date and `_at` a UTC timestamp. Historical date-only evidence must retain date precision. Do not invent source precision; new timestamp writes use UTC with `Z`. Existing applied migration filenames and SQL are retained.

Migration `0007_temporal_precision.sql` moves historical date-only closure, dismissal and check evidence to companion `_on` columns; existing UTC timestamps and application dates are preserved verbatim. Both date and timestamp availability evidence exclude listings from the queue.

Migration 0008 transfers known legacy counts into missing form records as Retrieved without inventing retrieval dates. Existing form records, including failure outcomes, are preserved. Conflicting legacy and authoritative counts abort that migration atomically; reconcile the deprecated evidence explicitly and retry, keeping the authoritative form unchanged unless separately corrected from source evidence. Missing legacy counts do not create forms. The API response shape is unchanged.

From `jobhunt-web/` using Node.js 24 or newer, run `npm ci`, `npm run cf-typegen`, `npx tsc --noEmit` and `npm test -- --run`. The test command runs synthetic in-memory SQLite upgrade/integrity checks followed by the complete Worker suite. `npm run dev` starts development; the current `DB` binding has `remote: true`, so development can access the configured remote D1 database. Use an isolated database or disable remote bindings before experiments with private data. Tests explicitly disable remote bindings. Deployment and remote migrations require separate authorization.

Queue roles link to `/listings/:id`, which displays company, effective fit, notes and a validated HTTP(S) application link. Details remain accessible for existing listings outside the open queue. The queue sorts by effective fit (Strong, Good, Stretch, then unassessed), followed by company and title without case sensitivity, then ID. Detail responses escape stored text and disable caching; unknown listing IDs return 404.

Listing details group saved drafts first, followed by other form questions in a collapsed section, preserving position/ID order within each group. Saved drafts have a Copy answer button with clipboard failure guidance; absent drafts show an explicit message. Questions and answers are read-only; importing questions and editing drafts are not implemented in the Worker.

Listing details include a human-confirmed Mark applied form, defaulting the application date to today in America/Los_Angeles. The same-origin form validates the date and records Applied only when no application already exists, preserving prior status/date on repeat submissions. Recorded applications leave the queue and appear in History at `/history`. This records bookkeeping only; it does not submit an employer application. External Access protection is user-confirmed; application-level authentication is not implemented. New deployment remains unconfirmed.

History represents all listings outside the active queue: applied, closed or dismissed, including listings never applied to. Navigation and detail back-links use `/history`; `/applications` redirects there for existing bookmarks. Application status and posting/queue state appear separately. History sorts by application date when available, otherwise recorded closure/dismissal date or timestamp, descending, then listing ID descending. This orders recorded evidence without fabricating date precision. A human-confirmed Mark closed action records the first UTC closure timestamp and preserves any historical closure date; it neither creates nor changes an application. Human-confirmed application bookkeeping remains available on historical listings for late recording.

Existing applications expose an explicit status form for Applied, Interviewing, Offer, Accepted, Rejected, Withdrawn or Closed. These are application lifecycle values, independent of posting closure. Historical custom statuses remain visible and escaped until deliberately replaced. Updates preserve the original application date and availability fields; stale forms return 409 instead of overwriting a newer decision. Status updates never create an application.

For environments still upgrading through migration 0008, pause traffic and writers while applying the migration and deploying its compatible Worker. Review authentication/access before exposing the mutation routes. Keep backups and operational query output outside this public repository. Applied migrations are tracked by name; never rename or edit them. A failed migration rolls back its own changes; earlier successful migrations remain applied. An old Worker rollback alone is incompatible after column removal.

From `jobhunt-web/`, use Git Bash on Windows. Inspect the target database’s migration ledger before selecting upgrade steps. Production already records 0007 through 0009. A backup is user-confirmed, but take a fresh backup before a later rollout if data has changed. Keep its path outside the repository.

```bash
npx wrangler d1 migrations list jobhunt --remote
backup_file="$(mktemp -u "${TMPDIR:-/tmp}/jobhunt-before-migrations-XXXXXXXX.sql")"
npx wrangler d1 export jobhunt --remote --output "$backup_file"
# Before 0008, only if 0002 and 0005 are applied and the legacy column exists:
npx wrangler d1 execute jobhunt --remote --command "SELECT count(*) AS conflicts FROM listings l JOIN application_forms f ON f.listing_id=l.id WHERE l.retrieved_field_count IS NOT NULL AND l.retrieved_field_count IS NOT f.field_count;"
npx wrangler d1 execute jobhunt --remote --command "SELECT count(*) AS to_transfer FROM listings l WHERE l.retrieved_field_count IS NOT NULL AND NOT EXISTS (SELECT 1 FROM application_forms f WHERE f.listing_id=l.id);"
# Only during a separately authorized maintenance window, after backup review:
npx wrangler d1 migrations apply jobhunt --remote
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

JH-047 through JH-059 provide the Worker scaffold, D1 schema, queue/details/draft display, History and human-confirmed bookkeeping in source. JH-054 through JH-059 have recorded synthetic local verification. The D1 form consumer and bounded retry logic are implemented in source. Board ingestion has a locally verified scheduled handler. Production scheduling, form retrieval dispatch and the D1 drafting handoff remain open.

The [backlog](BACKLOG.md) records delivery order and acceptance criteria. Cutover requires all necessary automated workflows **and manual operations** to function without Sheets, authenticated AI connectivity, private candidate-context migration, email reconciliation, verified unattended execution, and final source-to-target delta reconciliation. Preserve decisions, drafts, dates and application history. Verify release provenance and final data reconciliation, then retire Sheets dependencies and obsolete triggers without permanent dual writes. No cutover, deployment or live automation change is implied by documentation or local test completion.

See [JOURNAL.md](JOURNAL.md) for decisions and historical evidence.

### Approved-employer discovery (JH-012/JH-011)

Migration `0010_approved_board_discovery.sql` adds `discovery_boards` and `discovered_postings`. Enroll a board by recording its verified ATS provider (`ashby` or `greenhouse`), board token and company ID. Enrollment is private operational data. The Worker selects only boards whose company has `approved = 1` and rechecks that mapping after the network request.

Each scheduled event attempts one board in least-recently-attempted order. A pass validates the complete response and inserts up to 12 new published postings. The pending inbox retains employer, posting identity, application link, title, location when available and discovery time. Existing listings across queue and history are matched by hosted ATS URL variants or the exact published application link. JH-029 tracks the handoff from evaluation to preparation.

Run `npm test -- --run` in `jobhunt-web/` to exercise the scheduled entry point against synthetic local D1. The handler reports boards checked, additions, duplicates and deferred postings, and throws on a failed board. Production requires the compatible migration and Worker, a verified board mapping and a Cron Trigger. The checked-in Wrangler configuration has no trigger. Each pass caps the board at 512 KiB and 500 postings and makes one external request. Measure actual CPU and D1 usage during rollout. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

### Bounded D1 form retrieval and retries (JH-025/JH-040)

`retrieveOutstandingForms(db, options?)` in `jobhunt-web/src/form-retrieval-d1.ts` is an explicit, locally testable entry point for a subsequent internal scheduled handler. Pass an isolated local D1 binding, optionally a fixture `request` and deterministic `now`. Default `limit` is 1; accepted limits are 1-3. Do not point local experiments at the configured remote binding. No scheduling or HTTP endpoint is installed.

Selection excludes applications, closed/dismissed listings (date or timestamp), valid retrieved forms, unsupported outcomes and failures requiring review. Missing forms and Retrieved records with missing counts, mismatched question totals or missing question type/required evidence are outstanding. Imported null instructions or options are legitimate absent optional content and do not alone trigger retrieval. Order is effective fit then listing ID. This preserves the current active-queue policy; employer approval and suitability gates remain JH-012/JH-029. Migration `0009_form_retries.sql` adds attempt counts, retry state, due timestamps and attempt tokens. Transport failures (including body reads), HTTP 408/425/429 and 5xx receive at most three attempts per repair cycle, spaced 15 minutes after the first and one hour after the second. No sleeps or immediate retry loops are used. An atomic claim rechecks queue membership and the selected URL, then consumes the attempt before network work; interrupted attempts retain a due time, and an interrupted final attempt is Exhausted. Token guards prevent expired attempts from writing over newer results; only persisted outcomes are returned. New checked_at evidence clears checked_on for the superseded retrieval event. Other HTTP failures, malformed/oversized forms, persistence errors and identity conflicts require review; unsupported URLs never retry. Imported legacy Failed records have unknown causes and remain excluded with their original evidence intact until explicitly reviewed, rather than guessing their retryability. Migration 0009 does not classify or automatically requeue them; absence of optional question content is not evidence that a failure was transient.

Use the read-only [`form-retry-report.sql`](jobhunt-web/sql/form-retry-report.sql) for listing identity, outcome, attempt count, due time, sanitized reason and next action, including exhausted and unclassified legacy failures. Review source evidence and the cause before any separately authorized operational reset; there is no automatic reset or new mutation route. Retry state affects retrieval only and never changes application outcomes, fit, employer approval, drafts or manual question dispositions. Successful retrieval clears retry state and due time and resets the attempt count to zero, concluding that repair cycle. A later incomplete Retrieved record starts a fresh cycle, including successful records written by earlier versions with a retained attempt count. Synthetic fixtures cover recovery, exhaustion, due boundaries, terminal outcomes, interrupted claims and stale writers; operational execution and CPU usage remain unverified.

Before fetching, the form becomes Failed with unknown count. Each response is limited to 256 KiB, 200 questions and a 15-second network timeout; redirects fail rather than consume additional subrequests. One transactional D1 batch upserts metadata using `(listing_id, field_id)` and writes the authoritative retrieved count/status. Existing question row IDs, drafts and dispositions survive; obsolete questions are retained and cause Failed/review rather than deletion or false completeness. An aborted batch cannot commit partial questions or a success marker. Database unavailability may reject the invocation; earlier invalidation remains fail-closed. Each listing has a conditional claim and fenced writes; callers should still run bounded serial passes.

Limits verified against Cloudflare documentation on 2026-12-08: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) list 10 ms CPU per free invocation, 50 subrequests, 100,000 requests/day and five Cron Triggers/account. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) list 50 D1 calls/invocation (a batch counts once), 100 bound parameters/statement, 500 MB/database and 5 GB/account. [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) allows five million rows read and 100,000 rows written/day. This implementation uses at most one selection plus five D1 calls and one external fetch per listing (16 D1 calls and three fetches at limit 3), with two fixed-size SQL statements per persistence batch and at most 200 question upserts/listing. Selection scans and indexed writes also consume daily row budgets. These bounds do not prove compliance with 10 ms CPU on real ATS payloads; measure CPU and row usage during a separately authorized rollout before scheduling. No paid resources were added.
