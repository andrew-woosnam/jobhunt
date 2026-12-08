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

## Current architecture

- **Google Sheets:** Operational data store and user interface. Listings is the unapplied queue with editable Fit, derived Automated Preparation and derived application Priority; Applications tracks ongoing submitted applications; Job History retains terminal listings. Companies holds employer decisions; Application Forms records retrieval outcomes; Application Questions stores actual fields and drafts. Legacy Answers and DEMO are hidden; Answers remains historical drafting context.
- **Google Drive and Gmail:** Candidate materials and employer correspondence.
- **Scheduled ChatGPT workflows:** Discovery, evaluation, answer drafting and correspondence reconciliation.
- **Google Apps Script:** Deterministic application form retrieval for Ashby and Greenhouse, with incremental processing, persistent retrieval status and execution logging. Shared Ashby and Greenhouse board retrieval and availability reconciliation are implemented in source; live deployment and scheduled verification are pending.
- **GitHub:** Authoritative source for code, project documentation and the application drafting prompt (runtime retrieval pilot).

## Intended workflow

The goal is a continuously maintained queue of current, prioritized, application-ready opportunities. The following is the target workflow, not a description of functionality already implemented.

| Operation | Executor | Target cadence |
|---|---|---|
| Discover and research new employers | AI | Two or three times per week, plus ad hoc |
| Approve or exclude employers | Human | As needed |
| Retrieve postings from approved employers, normalize and deduplicate them, and filter obvious mismatches | Apps Script | Daily |
| Evaluate new listings for technical fit, eligibility, compensation tradeoffs and priority | AI | Daily |
| Retrieve actual application questions for suitable, previously unprocessed listings | Apps Script | Daily |
| Draft substantive answers using candidate evidence and employer context | AI | Daily |
| Review, reprioritize, dismiss or submit applications | Human | As needed |
| Reconcile unambiguous application confirmations | Apps Script | Daily |
| Verify continued availability of unapplied listings | Apps Script | Daily, preferably during board retrieval |

```mermaid
flowchart TD
    A["AI: Discover employers"] --> B["Human: Approve employers"]
    B --> C["Google Apps Script: Retrieve, deduplicate and filter listings"]
    C --> D["AI: Evaluate fit and priority"]
    D --> E["Google Apps Script: Retrieve application questions"]
    E --> F["AI: Draft substantive answers"]
    F --> G["Human: Review and apply"]
    G --> H["Google Apps Script: Reconcile confirmations"]
    C --> I["Google Apps Script: Verify posting availability"]
    I --> J["Update opportunity queue"]
    H --> J
```

**Eligibility and filtering.** Employer approval is a human decision. Use deterministic filtering for clear mismatches and reliable structured constraints; leave ambiguous cases for AI evaluation. Suitable listings at approved employers proceed to application preparation without mandatory individual approval. The user retains control over whether to apply, dismiss or reprioritize a listing.

**State and coordination.** Sheets is the shared persistent state. Each operation processes outstanding work, preserves existing decisions and avoids duplicate processing. Employer eligibility, listing suitability, availability, preparation progress and application lifecycle are distinct concepts; introduce separate fields only when implementation requires them. Confirmed posting closures should leave application history intact. A failed form request, network error or ambiguous redirect is not proof of closure. Present a prioritized, actionable queue rather than requiring the user to manage internal workflow states. Review is retired. Listings membership implies pre-application intent; application status belongs in Applications and Job History. Listings has no Status field; its Automated Preparation is derived from retrieval and drafting progress: Complete, Partial or Pending. This describes automation coverage, not permission or readiness to apply. Fit (Strong, Good, Stretch) is the AI assessment, manually overridable. Priority uses Fit base values Strong=1, Good=3, Stretch=4, plus one unless preparation is Complete; lower is earlier, and unrated listings have blank Priority. Strong Fit always outranks Good or Stretch regardless of preparation. Automated retrieval and drafting order by Fit, not Priority. Existing fit assessments are not automatically overwritten. Do not infer explicit employer approval from legacy decisions.

**Execution boundaries.** Prefer Apps Script for retrieval, filtering, validation and bookkeeping; retain scheduled ChatGPT tasks for open-ended research, nuanced judgment and writing. Defer unsupported or ambiguous cases to AI-assisted or manual review as appropriate. Cadences are approximate, not strict dependencies: a downstream operation can pick up newly available records on its next run. No paid LLM API or additional orchestration infrastructure is required for this design.

## Development and deployment

### Cloudflare prototype (JH-047 / JH-048)

`jobhunt-web/` contains an experimental TypeScript Cloudflare Worker with Wrangler, generated runtime types and Vitest tooling. This prototype does not replace the operational Sheets/Apps Script system. Synthetic migration and integrity checks are verified locally; source development does not authorize remote migration, live integration or deployment. The private operational backfill is reported complete by the user; this session did not inspect or modify remote D1. See JOURNAL.md for verification provenance.

The initial D1 migration defines companies, listings, applications and application questions. `/api/listings` returns listing IDs, company names, titles, apply URLs and effective fit (manual override before assessed fit), excluding closed, dismissed and applied listings. The Worker renders `/`, `/history` and listing details with shared navigation and `public/app.css`. The queue includes draft coverage; migration `0002_draft_coverage.sql` adds retrieved field counts and question dispositions. Coverage is Unknown unless the authoritative form status is Retrieved, its field count matches saved questions and every question has a draft or disposition; otherwise it counts drafts against questions with drafts or Needs Input, or shows No drafts needed. Apply all committed migrations to an isolated local database before testing manually. Paths without a matching asset or route return 404. Authentication and Sheets synchronization are not implemented.

Migration `0003_company_metadata.sql` adds employer descriptions and nullable approval (unknown, excluded or approved). It does not infer approval from existing records or introduce an eligibility consumer.

Migration `0004_listing_metadata.sql` adds nullable nonnegative salary bounds and `last_checked_at` (ISO 8601 UTC TEXT). Filtering and availability automation are not introduced by this schema change.

Migrations `0005_application_forms.sql` and `0006_question_metadata.sql` store retrieval outcomes and question type, required flag, instructions and options (JSON-encoded array TEXT when known). `application_forms.field_count` is authoritative; migration `0008_authoritative_field_count.sql` removes the deprecated `listings.retrieved_field_count` and queue coverage reads only the form record. Retrieval, question import and automation integration are separate work.

All temporal storage uses ISO 8601 TEXT: `_on` is a calendar date and `_at` a UTC timestamp. Historical date-only evidence must retain date precision. Do not invent source precision; new timestamp writes use UTC with `Z`. Existing applied migration filenames and SQL are retained.

Migration `0007_temporal_precision.sql` moves historical date-only closure, dismissal and check evidence to companion `_on` columns; existing UTC timestamps and application dates are preserved verbatim. Both date and timestamp availability evidence exclude listings from the queue.

Migration 0008 transfers known legacy counts into missing form records as Retrieved without inventing retrieval dates. Existing form records, including failure outcomes, are preserved. Conflicting legacy and authoritative counts abort that migration atomically; reconcile the deprecated evidence explicitly and retry, keeping the authoritative form unchanged unless separately corrected from source evidence. Missing legacy counts do not create forms. The API response shape is unchanged.

From `jobhunt-web/` using Node.js 24 or newer, run `npm ci`, `npm run cf-typegen`, `npx tsc --noEmit` and `npm test -- --run`. The test command runs synthetic in-memory SQLite upgrade/integrity checks followed by the complete Worker suite. `npm run dev` starts development; the current `DB` binding has `remote: true`, so development can access the configured remote D1 database. Use an isolated database or disable remote bindings before experiments with private data. Tests explicitly disable remote bindings. Deployment and remote migrations require separate authorization.

Queue roles link to `/listings/:id`, which displays company, effective fit, notes and a validated HTTP(S) application link. Details remain accessible for existing listings outside the open queue. The queue sorts by effective fit (Strong, Good, Stretch, then unassessed), followed by company and title without case sensitivity, then ID. Detail responses escape stored text and disable caching; unknown listing IDs return 404.

Listing details group saved drafts first, followed by other form questions in a collapsed section, preserving position/ID order within each group. Saved drafts have a Copy answer button with clipboard failure guidance; absent drafts show an explicit message. Questions and answers are read-only; importing questions and editing drafts are not implemented in the prototype.

Listing details include a human-confirmed Mark applied form, defaulting the application date to today in America/Los_Angeles. The same-origin form validates the date and records Applied only when no application already exists, preserving prior status/date on repeat submissions. Recorded applications leave the queue and appear in History at `/history`. This records bookkeeping only; it does not submit an employer application. Authentication remains unimplemented; live use and deployment require separate review.

History represents all listings outside the active queue: applied, closed or dismissed, including listings never applied to. Navigation and detail back-links use `/history`; `/applications` redirects there for existing bookmarks. Application status and posting/queue state appear separately. History sorts by application date when available, otherwise recorded closure/dismissal date or timestamp, descending, then listing ID descending. This orders recorded evidence without fabricating date precision. A human-confirmed Mark closed action records the first UTC closure timestamp and preserves any historical closure date; it neither creates nor changes an application. Human-confirmed application bookkeeping remains available on historical listings for late recording.

Existing applications expose an explicit status form for Applied, Interviewing, Offer, Accepted, Rejected, Withdrawn or Closed. These are application lifecycle values, independent of posting closure. Historical custom statuses remain visible and escaped until deliberately replaced. Updates preserve the original application date and availability fields; stale forms return 409 instead of overwriting a newer decision. Status updates never create an application.

For a later authorized rollout, use a maintenance window: migration 0008 removes storage used by the old Worker, so apply migrations and deploy the new Worker together while traffic and writers are paused. Review authentication/access before exposing the mutation routes. Keep backups and operational query output outside this public repository. Applied migrations are tracked by name; never rename or edit them. A failed migration rolls back its own changes; earlier successful migrations remain applied. An old Worker rollback alone is incompatible after column removal.

From `jobhunt-web/`, these PowerShell commands are provided for the operator; they were not executed remotely in this session:

```powershell
npx.cmd wrangler d1 migrations list jobhunt --remote
$backupFile = Join-Path $env:TEMP ("jobhunt-before-migrations-" + [guid]::NewGuid().ToString() + ".sql")
npx.cmd wrangler d1 export jobhunt --remote --output $backupFile
# If migrations 0002 and 0005 are already applied, run this preflight before 0008:
npx.cmd wrangler d1 execute jobhunt --remote --file sql/preflight-field-count.sql
# Proceed only after resolving conflicts and reviewing the backup:
npx.cmd wrangler d1 migrations apply jobhunt --remote
npx.cmd wrangler d1 execute jobhunt --remote --file sql/verify-integrity.sql
npm.cmd run deploy
```

The preflight expects zero conflicting counts; if 0005 has not been applied, no authoritative form records exist yet and the migration performs the transfer itself. After migration, verify no foreign-key violations, duplicate identities, orphan forms or legacy count column. The report also counts mismatched form/question totals as retrieval/import work; coverage remains Unknown for those records. Compare private source-to-target counts and content against the private backfill report separately, then check `/`, `/history`, the `/applications` redirect and representative details. Do not alter application status to resolve retrieval or availability discrepancies. Test migration behavior locally with `npm test -- --run`; it uses synthetic isolated databases and disables remote bindings.

Apps Script source and its manifest live in [`apps-script/`](apps-script/). Google hosts and executes the script; the repository is the source of truth. Use Google's [clasp CLI](https://developers.google.com/apps-script/guides/clasp) to synchronize local source with an existing Apps Script project.

One-time setup: install `@google/clasp`, enable the Apps Script API, authenticate with `clasp login`, and configure a local `.clasp.json` for the target project. Keep project-specific configuration and credentials out of Git.

After reviewing and committing changes, deploy from the repository root:

```sh
git pull --ff-only && (cd apps-script && clasp push)
```

For availability, run `node tests/availability.test.js` locally, deploy using the command above, then run `previewJobAvailability` (or the Job Hunt menu preview) and inspect execution logs. Preview makes no tracker writes. Verify proposed closures against live postings before manually running `checkJobAvailability` and installing a daily time-driven trigger for that function. It updates Last Checked only for verified open listings; confirmed closures move to Job History with Status and Next Action set to Closed and Last Checked recording the first archived observation. Unsupported and uncertain results are logged and left unchanged. An interrupted append-before-delete transfer can resume if the archived row still matches, closure is reconfirmed and no application exists; conflicts require review. Avoid concurrent tracker edits during live reconciliation. Retain existing AI availability checks until JH-045 is verified and JH-046 is completed.

Manage scheduled triggers, authorization and execution history in Apps Script. Avoid editing source in the hosted editor because subsequent pushes replace the remote source. Automated deployment is deferred.

AI workflow instructions are being piloted as version-controlled Markdown in [`prompts/`](prompts/). The existing application drafting task is configured to fetch [`draft-answers.md`](prompts/draft-answers.md) from the default branch on each run and report the file revision. It must stop without writes if retrieval fails. Task scheduling, connections, private tracker configuration and candidate evidence remain outside the public repository. Changes to this prompt require no Apps Script deployment; scheduled execution of the new configuration has not yet been verified.

## Project status

Application form retrieval (JH-004), AI drafting integration (JH-026), derived preparation visibility (JH-041) and retirement of legacy listing-specific motivation storage (JH-032) are implemented. Unattended execution, failure recovery and practical application quality still need verification.

Next, validate and schedule availability reconciliation (JH-045), retire redundant AI availability checks (JH-046), formalize employer approval (JH-012), retrieve postings from approved employers (JH-011), and integrate listing suitability evaluation. Continue validating preparation during normal use. Retain existing AI workflows until their replacements are verified. No paid LLM API or additional infrastructure is planned.

See the [engineering journal](JOURNAL.md) for design decisions and results, and the [backlog](BACKLOG.md) for current priorities.
