# Engineering Journal

A concise record of observations, decisions, experiments, tradeoffs and outcomes. Entries describe evidence and direction at the time; the current Workers/D1 direction below supersedes the November Sheets/Apps Script target without invalidating its completed milestones.

## 2026-11-24 — Establishing a baseline

### Status quo

The existing system consists of several loosely coordinated components:

| Component | Responsibility |
|---|---|
| Google Sheets | Opportunity tracking, employer registry, reusable answers |
| Google Drive | Professional experience, resumes, application materials |
| Gmail | Employer correspondence |
| Scheduled ChatGPT tasks | Discovery, evaluation, answer drafting, correspondence reconciliation |
| Interactive ChatGPT sessions | Targeted research and application preparation |

Sheets serves as both the operational data store and the user interface. Three independently scheduled AI workflows perform much of the routine maintenance.

This arrangement is useful, inexpensive and flexible, but far from hands-off.

### Product shortcomings

- Postings can become stale or close before I review them.
- Opportunities aren't consistently application-ready.
- Application decisions still require manual bookkeeping.
- Discovery coverage is difficult to assess.
- Workflows require more supervision than intended.

Ideally, I should be able to sit down with a current, prioritized, application-ready queue and spend my time applying rather than maintaining it.

### Technical shortcomings

- Posting availability and application status are conflated.
- Workflow coordination relies largely on scheduling and prompt instructions.
- LLMs are responsible for some inherently deterministic operations.
- Structured data is inconsistently represented.
- Processing failures and incomplete work are difficult to diagnose.

Idempotency, failure recovery, redundant inference and protection of manual edits warrant further investigation.

### Initial findings

A snapshot of the tracker contained 46 opportunities, 34 of which were awaiting review or application. All 34 lacked preliminary motivation answers. At least one potentially closed posting remained marked for application.

The system is generating useful opportunities, but not consistently maintaining an application-ready queue.

### Direction

Retain the components that work well. Establish and triage a backlog of product and technical shortcomings before committing to architectural changes.

An initial candidate for improvement is one-click tracker refresh: verify posting availability, detect material changes and accurately update relevant state and timestamps.

Select infrastructure based on concrete requirements rather than anticipated complexity.

## 2026-11-24 — Reassessing priorities

Development is beginning to compete with the project's primary purpose: submitting job applications. The existing system is reasonably functional, and many proposed improvements address technical shortcomings rather than practical obstacles.

### Observations

- Drafting responses to application questions is the largest recurring source of friction, requiring repeated interactions with AI.
- New openings at previously approved employers should not require redundant approval. Individual listings should still be ranked by suitability and dismissible independently.
- Discovering that a posting has closed is a minor inconvenience. Automatically recording closures and when they were first observed would be useful, but historical analysis is not a priority.
- Application tracking should eventually be handled automatically through employer confirmation emails.
- A standard resume is currently sufficient; automated tailoring offers little immediate value.

### Direction

Reprioritize the backlog according to demonstrated problems and anticipated time savings, accounting for development and maintenance costs.

First, experiment with retrieving questions from application forms and preparing tailored answers in advance. Evaluate feasibility and practical value through actual applications before investing in dedicated software or infrastructure.

## 2026-11-24 — JH-004: Application question retrieval

Investigated five listings across Ashby and Greenhouse. ChatGPT could retrieve the Greenhouse application questions but failed on all four Ashby forms due to client-side rendering.

Deterministic retrieval appears more promising: Greenhouse offers a documented public API, while Ashby appears to expose an undocumented frontend GraphQL endpoint. Neither mechanism has been tested directly.

Favor ATS-specific HTTP adapters for retrieving and normalizing questions. Reserve LLM usage for answer drafting and defer browser automation until necessary.

Next step: validate both endpoints against the five sample listings before implementing the retrieval layer.

### Experiment results

Direct retrieval succeeded for Figma (Greenhouse's documented Job Board API) and DuckDuckGo (Ashby's undocumented frontend GraphQL API). Both responses contain job metadata, question wording, field identifiers and types, required flags, and selection options. Some constraints, such as word limits, are expressed in prose.

This validates feasibility for one posting per ATS. The other three Ashby postings and cookie-free request replay remain untested.

Proceed with lightweight ATS-specific adapters. Accept the maintenance risk of Ashby's undocumented interface: retrieval failure should leave the opportunity available for manual application, not block the workflow or be mistaken for a form with no questions. Retain representative responses as test fixtures.

### Prompt injection

The DuckDuckGo application form contains an embedded instruction targeting AI-generated answers. This demonstrates a practical security risk when processing external content with LLMs.

Treat job descriptions, application questions, employer websites and correspondence as untrusted input. Prefer deterministic extraction, restrict model permissions and validate generated outputs before downstream use. Extraction reduces but does not eliminate prompt injection risk.

Investigate proportionate safeguards when implementing LLM-assisted application preparation. Retain this example as a regression test case.

### Validation completed

Cookie-free HTTP requests successfully retrieved application forms for all four Ashby postings using the same GraphQL query. Combined with the earlier Greenhouse test, deterministic retrieval succeeded for all five sample listings.

Eight substantive written questions were identified across three postings. The other two require no bespoke written answers, demonstrating an opportunity to avoid unnecessary LLM inference.

Retrieval feasibility is established. Accept the maintenance risk of Ashby's undocumented API and proceed with a minimal implementation that degrades gracefully.

### Implementation direction

A standalone CLI would validate retrieval but offer little practical improvement over manually copying application questions.

Instead, use Google Apps Script to automate deterministic retrieval within the existing spreadsheet-based system. Scheduled ChatGPT tasks will continue handling discovery, evaluation and answer drafting, with Sheets serving as shared persistent state.

This provides meaningful end-to-end automation without introducing hosting, deployment infrastructure or a database migration. Apps Script's built-in services and scheduled triggers incur no additional charge for this workload, subject to consumer-account quotas. Reconsider Go and dedicated infrastructure when demonstrated limitations justify them.

### Implementation results

Implemented ATS-specific retrieval in Google Apps Script, with dedicated spreadsheet tabs for forms and questions. Added incremental processing, duplicate prevention, batched writes and execution logging.

Processed all 33 eligible opportunities in approximately 43 seconds: 24 retrieved forms containing 316 fields, seven HTTP 404 responses, one missing Ashby form and one unsupported URL. Both ATS adapters and empty-queue behavior were validated. Batched writes substantially improved observed execution time, although HTTP timings may also have contributed.

Retrieval also exposes potentially stale postings, suggesting an inexpensive opportunity to improve availability tracking.

### Source control

Use GitHub as the authoritative source for Apps Script code and Google's hosted project as its execution environment. Manage synchronization with Google's clasp CLI; local authentication succeeded. Prefer manual deployment with clasp push for now rather than introducing CI/CD. Keep account credentials and project-specific configuration outside the public repository.

Next: import the working script into GitHub, enable or verify scheduled execution, and integrate the existing answer-drafting automation. Evaluate practical value before further refinement.

## 2026-11-24 — Deterministic workflow boundaries

Rather than consolidating scheduled tasks for consistency alone, decompose workflows into small operations and assign each to the simplest suitable executor.

Move mechanical work into Google Apps Script: known-employer job board retrieval, normalization, deduplication, explicit eligibility filtering, availability verification, application form retrieval, exact answer reuse, unambiguous email reconciliation and state updates. Reserve scheduled ChatGPT tasks for open-ended employer research, nuanced fit and priority assessment, tailored answer drafting and ambiguous interpretation. Preserve human control over consequential decisions and submissions.

Keep Sheets as shared persistent state and GitHub as the source of truth for code. Avoid paid LLM APIs and additional infrastructure for now. Migrate incrementally, inspecting existing automation responsibilities before replacing them.

Finish and evaluate JH-004's answer-drafting integration first. Then investigate deterministic discovery at known employers alongside availability verification, reusing ATS adapters where practical. Address email reconciliation separately, subject to mailbox access.

### Delivery boundaries

The retrieval MVP is implemented, manually validated and committed to GitHub. The original JH-004 scope bundled a completed capability with its operational deployment, downstream integration and product evaluation. Close JH-004 as deterministic question retrieval; track scheduled execution (JH-025), integration with the existing answer-drafting task (JH-026) and real-application evaluation (JH-027) independently.

Prefer backlog tickets with one independently verifiable outcome and explicit dependencies. Prioritize JH-026 now; JH-025 can be verified independently. Known-employer ATS discovery (JH-011) is promoted from parked work as a candidate for deterministic migration, alongside availability verification (JH-001). Avoid speculative infrastructure and paid LLM APIs.

## 2026-11-24 — JH-026: Legacy schema and redundant responsibilities

Reviewing the spreadsheet revealed overlapping responsibilities resulting from incremental development and changing automation requirements.

### Observations

- The legacy `Why This Company & Role?` column in Jobs assumes every application requires a motivation answer. Actual application questions are now retrieved deterministically and stored separately, making this assumption and dedicated column largely obsolete.
- The Answers tab mixes reusable candidate experience with employer-specific historical answers, blurring the distinction between reference material and application-specific content.
- Employer `Interest` and `Decision` fields are currently redundant in practice, with a direct correspondence between High/Target and Medium/Consider.
- Existing scheduled automation instructions retain expectations from earlier iterations of the spreadsheet, creating coupling between schema changes and independently maintained prompts.

### Direction

Establish a single authoritative location for each type of information. Distinguish reusable candidate reference material from answers to specific application questions. Preserve existing content while retiring superseded fields and updating their consumers.

Resolve answer-storage redundancy as part of JH-026 rather than introducing a separate, comprehensive schema redesign. Address employer eligibility and reusable answer organization within their respective backlog tickets.

Going forward, review existing fields and automation responsibilities when introducing replacement functionality. Avoid accumulating parallel mechanisms that serve the same purpose.

### Version-controlled AI instructions

Extend GitHub's role as the source of truth to AI workflow instructions. Store generic prompts in version-controlled Markdown files, with scheduled ChatGPT tasks acting as lightweight entry points that retrieve the current instructions at runtime. Keep schedules, connections and private operational configuration outside the public repository.

Pilot this approach with JH-026. Verify that scheduled execution can retrieve the intended revision, report which revision was used and fail without modifying data if retrieval is unsuccessful. Defer broader migration until validated; no paid LLM API or custom deployment tooling is needed for the proposed approach.

### First drafting run

A manually initiated run of the GitHub-backed task considered five listings and wrote four motivation answers with zero reported write failures. Independent read-back confirmed the reported prompt blob SHA (`ecd77650d1c3a842ce4c0bff87fe2e4837172612`), four persisted drafts on eligible listings, and unique question identities. The drafts were reasonably specific and grounded; routine fields and questions requiring unconfirmed technical experience remained blank. No complete pre-run snapshot was available to independently establish that all unrelated cells were unchanged.

This validates the initial instruction retrieval and drafting path, but not unattended execution, technical-answer quality, repeat-run behavior or retrieval-failure handling. Repeat the run unchanged to check draft preservation and whether unresolved questions impede queue progress. Defer prompt refinement to JH-033.

### Repeat drafting run

A second manually initiated run used the same prompt revision and added five drafts, including technical accomplishments and interests. Independent read-back confirmed nine total drafts, all four earlier answers unchanged, all drafted questions on eligible retrieved forms, and no duplicate question identities. The new accomplishment answers were relevant and within the form's word limit. An unresolved experience question did not prevent progress to another listing. Some optional substantive questions were only answered on the second run, despite being available during the first; monitor completeness during practical evaluation.

Manual integration and repeat-run checks passed for the observed cases. Unattended execution and fail-closed prompt retrieval remain untested. No prompt or schema changes are needed to finish baseline verification.

## 2026-11-24 — JH-041: Derived application readiness

Added a formula-derived Preparation column at the end of the existing native Jobs table to preserve the established column positions. It is independently filterable and does not change application status, priority, or availability. Joins use the stored Apply URL, and a retrieved form must have a matching field count before it can be Ready. Failed, unsupported or inconsistent forms require manual preparation. Missing forms are Pending Retrieval; unresolved substantive questions are Pending Drafting or Needs Input (the latter takes precedence). Routine fields are still completed by the applicant.

Added only one persisted question-level field, Draft Disposition. Not Needed denotes a routine field; Needs Input denotes an applicant decision or missing evidence; blank with no draft is unresolved. A nonblank Draft Answer resolves that question regardless of disposition. Existing drafts remain intact. Required cover letters are treated as needing applicant input unless prepared; optional substantive questions remain in scope. Existing retrieval code appends its original question columns, so new fields start unclassified without a script deployment.

Migrated 316 existing question records: 295 routine dispositions, seven Needs Input, nine existing drafts and five pending substantive questions. Tested live formulas in five representative Jobs rows before rolling out to all 46 populated rows. Independent comparison against the joined form/question data found no mismatches: 16 Ready, three Pending Drafting, five Needs Input, nine Manual Preparation and 13 Pending Retrieval (all 13 are later/terminal application states with no retrieved form). The native table and filter were expanded to cover the new column; existing status and priority dropdown definitions were retained. Verified the failed and unsupported form cases, jobs without bespoke questions, full drafts, and partial drafts with blockers. No native visual inspection was available.

Updated the versioned drafting prompt and scheduled task authorization to permit writing only blank dispositions or blank draft cells, and the existing discovery task to copy a row-relative preparation formula into missing populated rows. Formula copies are limited to populated rows to avoid inflating the used range and interfering with appends. This is an interim integration; future deterministic discovery should initialize the formula itself. Unattended disposition updates and formula propagation on newly added rows have not yet been observed. Existing deployment and schedules were not changed.

## 2026-11-24 — Tracker schema cleanup

At the user's request, retired the legacy Jobs motivation column ahead of JH-027. Preserved all three existing drafts verbatim in Answers with listing identity, URL, and historical-draft provenance (not verified application submissions), and verified the migration before deleting the source. Updated the versioned drafting instructions and all three scheduled job workflows to remove their dependency on the retired column. Existing retrieval code is header-based and does not depend on it.

Removed Companies Interest after verifying its exact redundancy with Decision across all 56 employers (11 Target and 45 Consider). Retained those decisions unchanged; this does not establish explicit approval under JH-012. Moved derived Preparation beside Status and hid the synthetic DEMO tab without deleting it. Verified the native Jobs table/filter and all 46 listing status/preparation pairs after the move; no mismatches. Retained legacy Status semantics pending JH-001/JH-029 because current retrieval, drafting, discovery, and reconciliation still depend on them. Unattended executions and visual layout remain unverified.

Archived Answers alongside DEMO by hiding both tabs, retaining historical drafts, reusable narratives and factual caveats. Application Questions is the sole operational destination for listing-specific answers; Answers remains read-only reference material for drafting. Under JH-016, prefer candidate evidence and relevant prior application answers over maintaining a separate answer bank.

The target user experience is one prioritized, actionable application queue: explicitly approved employers, suitable and available listings, and automatically prepared answers, without mandatory per-listing approval. Preparation and application lifecycle remain distinct internally, but the interface should emphasize the next action rather than expose redundant workflow controls. Retire Review/To Apply and separate posting closure from application outcomes as JH-012, JH-029 and JH-001 establish their replacements. Prioritize the employer-first pipeline while validating preparation through normal use.

## 2026-11-24 — Active application workspace

Consolidated visible workflow state into derived Next Action (Apply, Pending Retrieval, Pending Drafting, Needs Input, Manual Preparation, Applied or Interviewing). Retired Review and normalized pre-application rows to the hidden To Apply compatibility marker rather than requiring a separate approval action. The deployed retrieval script still uses Status, so the hidden field remains temporarily; employer approval is not inferred from legacy company decisions. The employer-first eligibility gate remains JH-012/JH-029 work.

Moved five terminal listings (three Closed, two Rejected) into Job History, retaining URLs, dates, notes, priority and terminal state; verified all literal cells against the source before removal. Jobs retains 41 active listings (33 unapplied and eight applied); associated forms and questions are unchanged. Updated discovery to deduplicate against history and archive terminal rows only after verified copying, reconciliation to recognize terminal history, and drafting to process active candidates only. Verified current formula values, native table coverage, hidden columns and updated task prompts. Future automated archival and visual layout remain unverified. No Apps Script redeployment required for this interim change.

### Separate submitted applications

Moved eight Applied listings from Jobs into Applications; verified preserved literal values. Jobs now contains 33 unapplied listings, Applications contains eight submitted ongoing applications, and Job History contains five terminal listings. Membership in Jobs should imply pre-application status; only Applications and Job History need a lifecycle/outcome field. Updated discovery and email reconciliation to transfer rows safely and deduplicate across all three tabs, and drafting to use Jobs membership. Updated the retrieval script in Git to accept a status-free Jobs schema and exclude submitted/terminal identities. Deployment is still required before deleting the temporary hidden Status field and simplifying the Next Action formula; the deployed script otherwise ignores status-free rows. Employer approval remains separate unfinished work. Automated transitions have not yet been tested unattended.

Renamed Jobs to Listings to distinguish the unapplied queue from Applications and Job History. Updated the three scheduled workflows, drafting prompt, documentation and Apps Script source. The prior deployed script still references Jobs by name; deploy the updated source with clasp push before the next form-retrieval run. The new source accepts either name during migration.

### Deployment and final status cleanup

User reported deploying the renamed, status-optional Apps Script via clasp. Reviewed repository source against live headers and records: 33 eligible listings, zero pending form retrievals, 46 distinct listing URLs across the three lifecycle tabs. Simplified Next Action and removed the hidden Status column from Listings; all 33 existing action values and other displayed cells matched the pre-migration values, and the native table and filter cover the new schema. Applications and Job History retain Status. The prior scheduled email sync matched and verified one confirmation and left an ambiguous confirmation untouched; read-back confirmed the recorded application date and status. Closed JH-013 baseline validation. New cross-tab transitions and post-deployment scheduled Apps Script execution remain unverified. The existing failed-form retry defect remains JH-040; employer approval and suitability gating remain JH-012/JH-029. No additional Apps Script deployment was needed for the sheet-only cleanup.

Simplified Listings' derived field to Automated Preparation: Complete, Partial or Pending. Complete covers successfully retrieved forms with all bespoke questions addressed; Pending covers outstanding automated retrieval or drafting, including listings with other unresolved human-input questions; Partial covers failed, unsupported or inconsistent retrieval or remaining human-input questions after automated work is exhausted. This is informational, never an eligibility gate. Verified all 33 formula results (16 Complete, 12 Partial, five Pending) and preserved other listing values. Updated the affected scheduled instructions and versioned drafting prompt. No Apps Script changes or redeployment required; unattended runs and native visual layout remain unverified.

### JH-043 — Fit and calculated application priority

Migrated the existing 1–3 ratings across all 46 records to editable Fit (Strong, Good, Stretch), preserving prior judgments rather than re-evaluating roles. Listings Priority is now Fit rank plus one unless Automated Preparation is Complete; missing or invalid inputs leave it blank. Preparation workflows order by Fit so promising incomplete applications are not deprioritized. Verified all 33 live priorities (12 first, 13 second, eight third), all nine matrix cases and blank/invalid inputs; removed temporary fixtures. Preserved Fit through lifecycle transfers and added conditional cell colors for Fit, preparation and lifecycle Status plus centered Priority. The Sheets connector supports conditional cell colors, not individual dropdown-chip colors. Updated all three scheduled workflows, versioned drafting instructions, README and Apps Script source. JH-043 implementation is complete; clasp deployment of Fit-ordered retrieval and unattended runs remain to be verified. Native visual rendering was unavailable.

Refined JH-043 priority to favor fit over preparation: Strong 1/2/2, Good 3/4/4, Stretch 4/5/5 (Complete/Partial/Pending). Verified all 33 live listing formulas and centered Fit and Automated Preparation throughout relevant tables. Updated discovery instructions and README; no Apps Script change required.

### JH-037/JH-038 — Scheduled retrieval baseline

User temporarily set the Apps Script trigger to ten-minute intervals and supplied two completed time-driven executions on November 24 at 15:24:32 and 15:34:32 Pacific (3.14 s and 8.413 s). Independently read the tracker: 33 eligible listings, zero pending form retrievals, 24 retrieved forms, eight failed forms, one unsupported ATS and 316 unique question identities. Closed trigger configuration and unattended baseline checks. New-listing retrieval and Fit ordering still need observation during ordinary use; JH-039 covers the handoff to drafting. The execution log details and deployed source revision were not independently accessible. Restore a less frequent trigger after testing.


## 2026-12-08 - Schema and operational backfill provenance

The user reports the operational data backfill completed. No private backfill data or report is committed, and remote D1 is not inspected or modified in this development session. Operational completion is user-reported; the integrity checks documented here are independently reproducible synthetic local checks, not certification of the remote database.

Use application_forms.field_count as the single retrieved-count authority. Deprecate the listing count now; migrate its consumer and remove the column in JH-059. Retain applied migration filenames and SQL. Temporal values use ISO 8601 TEXT: calendar dates in _on, UTC timestamps in _at. Add companion date columns and move date-only legacy evidence without inventing midnight or source timezone. Posting availability stays independent of application lifecycle.

History is the complement of the active queue, including dismissals and never-applied closures. Closure records availability only; applications retain independently recorded lifecycle status and application date. Synthetic upgrade checks verify unchanged dates, exact UTC timestamps, drafts and employer decisions, empty foreign_key_check and SQLite integrity_check=ok. D1 binding tests verify constraints and foreign keys; SQLite integrity_check runs separately because the D1 binding does not authorize that pragma. No remote integrity claim is made.

JH-059 removes the deprecated listing count after a guarded evidence transfer. Known legacy counts create only missing form records, without fabricated retrieval dates; authoritative records are never overwritten. Conflicting counts abort atomically, verified through both the D1 migration runner and SQLite rollback tests. Explicit reconciliation and retry preserve drafts, application dates/statuses, employer approval, fit overrides and closure dates. Missing/failed/unsupported forms and mismatched question totals remain Unknown. The final synthetic suite passes 31 Worker tests and three SQLite migration/integrity checks; source/test TypeScript checks and existing availability fixtures also pass. Private source-to-target backfill totals/content and remote integrity were not reverified. Rollout must coordinate the destructive column removal and new Worker in a maintenance window; reverting only the Worker is insufficient.

## 2026-12-08 - Workers/D1 direction and cutover boundaries

Workers and D1 supersede Sheets/Apps Script as the intended operational architecture. The implemented database and frontend are no longer parked ideas (JH-023/JH-024); their remaining consumers and operational cutover are separate deliverables. Retain completed legacy retrieval/drafting milestones as historical evidence, not proof of Worker automation. Prefer the existing Worker, native Cron Triggers and bounded incremental D1 work; minimize routine LLM involvement. Internal scheduling needs no external endpoint or additional Access application. Verify current free-tier limits before bulk implementation rather than assuming paid infrastructure is necessary.

The user verified remote inventory: 65 companies, 49 listings, 23 applications, 34 forms and 338 questions; zero foreign-key violations, missing question metadata, form/question count mismatches or orphan questions. Remote backup completed; JH-059 preflight found zero conflicts and zero legacy counts requiring transfer. Employer approval schema/backfill is complete as reported; approval UI and consumers remain outstanding. These user-verified results supplement the earlier synthetic checks; no remote queries or new tests were executed in this documentation reconciliation. Migrations 0007/0008 and the matching new deployment remain unconfirmed. The user confirms external Cloudflare Access protects the existing Worker; this does not establish application-level authentication or scheduled ChatGPT machine access.

Deliver retrieval/retries, conservative routine classification and shared ATS discovery/filtering/availability first. Prove authenticated scheduled ChatGPT connectivity before migrating incremental AI consumers. Then cover company management and all remaining manual operations, migrate the 18 reusable answers privately, reconcile email, and verify unattended execution/final deltas before retiring Sheets and obsolete triggers. Preserve a single operational authority, human decisions, drafts and history; no permanent dual writes. Existing Gmail integration and Drive remain preferred where practical.

Remote Wrangler --file execution has not displayed SELECT results in the user's environment. Operator instructions now use short --command queries for visible evidence and Git Bash syntax. Live rollout, task edits and retirement remain separately authorized operations.

## 2026-12-08 - JH-025 D1 retrieval persistence

Invalidate retrieval evidence before network work, then atomically upsert question metadata and finalize form status using D1 batch transactions. Preserve drafts/dispositions and obsolete identities; extra stored identities require review rather than deletion. Interrupted/failed records remain Failed for explicit recovery until JH-040 adds bounded retry policy. Default to one listing, maximum three, with response/question/time bounds after reviewing current Cloudflare free-tier limits (linked in README). Synthetic tests prove rollback after an injected mid-batch failure and subsequent explicit recovery. These checks do not establish production CPU usage or operational execution. No schedule, remote D1 operation or deployment was performed.


## 2026-12-08 - JH-040 bounded retrieval retries

Use feature-specific persisted attempt counts and due times: three total attempts, 15-minute then one-hour spacing for transport failures and HTTP 408/425/429/5xx. Unknown legacy failures and malformed, terminal, unsupported or inconsistent evidence require review rather than inferred retryability. Conditional claims consume attempts before network work, and tokens fence stale question/status writes after interrupted recovery. An interrupted final attempt is exhausted, preventing unbounded work. Preserve all question identities, drafts, dispositions and human decisions. A read-only SQL report exposes causes, due times and review actions; no reset endpoint, schedule or rollout is added.

Synthetic local verification: 82 Worker tests and three SQLite migration/integrity checks pass; source/test TypeScript checks pass. Operational execution, production CPU measurement and remote migration remain unverified. No deployment or production schedule change was performed.


## 2026-12-08 - JH-025/JH-040 correctness follow-up

Imported null question instructions/options represent absent optional content, not incomplete retrieval evidence; missing type/required evidence or inconsistent counts still trigger repair. Successful retrieval now concludes the retry cycle by resetting its count. Later repairs start fresh even for earlier successful records retaining three attempts. Imported unknown-cause failures remain excluded for review, without reclassification or loss of evidence.

Claims recheck current queue membership and URL and clear superseded checked_on evidence when writing checked_at. Token-guarded finalization returns only outcomes actually persisted, including stale success/failure execution tests. Synthetic verification passes 95 Worker tests, three SQLite migration checks and source/test TypeScript checks; drafts, dispositions and identities remain preserved. Employer/suitability gating (JH-012/JH-029) and production scheduling (JH-067) remain separate. No remote D1, scheduling or deployment changes were performed.

## 2026-12-10 - JH-068 salary backfill reconciliation

Exact posting URL reconciliation found 30 missing D1 salary ranges with intact values in the legacy tracker. The authorized data-only repair filled both bounds for those records in one guarded statement. Remote read-back confirmed all 30 ranges and preserved the posting URLs and salary fields for the other 19 records, including all 12 existing ranges. Seven listings still lack both bounds and had no matching range to transfer. Ongoing capture remains part of JH-029.

## 2026-12-15 - JH-072/JH-073 public board validation

Local requests reproduced the 12 reported outcomes. Six complete boards exceeded 512 KiB (544,222–1,713,965 bytes, 26–449 jobs). The four Ashby boards in that group also used the same `/application` suffix as DuckDuckGo. Greenhouse hosted links sampled for CircleCI and Squarespace redirected to HTTP. Their HTTPS equivalents returned 200, so only those exact board and posting URL patterns qualify for an upgrade. Fresh requests through the revised adapter returned unique IDs and HTTPS links on all nine boards.

SurveyMonkey returned zero jobs on Greenhouse and 37 listed jobs on [Ashby](https://jobs.ashbyhq.com/surveymonkey). [Schoolhouse](https://schoolhouse.world/careers) linked to the empty `schoolhouse-world` Ashby board. Postman's Greenhouse endpoint returned 404 while its [Workday board](https://postman.wd108.myworkdayjobs.com/careers) reported 51 openings. No enrollment changes were made.

The largest normalized binding measured 102,447 bytes. In local workerd, three batches of ten replays per snapshot averaged up to 6.8 ms per replay including normalization and serialization. This measures elapsed time without live networking or D1. The [10 ms free Cron CPU budget](https://developers.cloudflare.com/workers/platform/limits/) still needs operational verification. All 138 Worker tests, three SQLite checks and both TypeScript checks passed locally. No deployment or production D1 access.

## 2026-12-15 - Incremental discovery and title screening

The user reports a successful initial bulk import and verified idempotency on repeat. The import screened new identities and left earlier discoveries pending. Same-week discovery is sufficient, so ongoing maintenance targets a successful refresh every 48 hours per board.

Each bounded processor resumes from the due times or screening versions stored in D1, so either can run first. Separate Cron Triggers isolate failures and give screening its own CPU budget even when discovery handles a large board. Staggering reduces contention. The [account limit on triggers](https://developers.cloudflare.com/workers/platform/limits/) warrants reserving them for workflows that benefit from isolation.

The user confirms JH-018 is deployed and migrations through 0012 are applied. Scheduled screening passed local integration tests and awaits deployment. Unattended progress, board refresh intervals and production resource usage still need verification.

## 2026-12-16 - JH-061.1 authenticated MCP transport

The user verified interactive and scheduled read-only calls to OpenAI’s public documentation MCP server. To isolate authentication from persistence, the Worker now serves only `ping` over the MCP SDK’s stateless HTTP handler. Access owns OAuth and the Worker verifies the forwarded application JWT against a separate audience and one email. The [live check](docs/mcp-poc.md) must establish whether path-specific discovery works alongside browser Access and whether unattended calls continue past token expiry within the free CPU budget.

Local verification passed 253 Worker tests including seven synthetic MCP checks, six SQLite checks, eight bulk-discovery tests, both TypeScript checks and a Wrangler dry run. The bundled Worker also answered a signed ping in local workerd with mocked keys and no D1 binding. No live configuration or execution. JH-061 remains open through the subsequent synthetic D1 write and read-back experiment.

## 2026-12-17 - MCP findings and automatic Queue intake

**User-reported production experiments, December 16–17.** The private Jobhunt endpoint was deployed and connected to ChatGPT through Cloudflare Access Managed OAuth. Authenticated interactive and unattended scheduled pings succeeded. Unattended access continued beyond the initial 15-minute token lifetime. The refresh exchange and multi-day continuity remain unverified. Unauthenticated and invalid-bearer requests to the intended endpoint returned HTTP 401. Representative browser and API routes remained protected. Alternate hosts and preview URLs still need full checks. The connection required a callback-path wildcard restricted to ChatGPT’s origin. Investigate narrowing it to an exact URI.

Temporary diagnostics paired whole-invocation CPU and wall time with an opaque module-state ID, MCP invocation ordinal and outbound JWKS attempts. Shortly after deployment, the first run reached a mix of Worker versions. All ten requests in the second run reached the instrumented version. All diagnostic pings succeeded. Across 15 instrumented successes, first MCP invocations in newly observed module states used about 19–32 ms CPU and attempted JWKS retrieval. Later invocations in reused states used about 3–9 ms without another fetch. One ID appeared in both runs about three minutes apart.

First use and key retrieval correlated strongly with higher CPU. These timings cannot separate cryptographic preparation, SDK initialization and runtime behavior, identify physical isolates or establish free-tier reliability. Production flamegraph capture failed despite concurrent traffic. Keep the diagnostics and defer further profiling until representative workloads justify it.

**Direction.** The user added recent listings manually in D1 and has yet to see automated Queue intake. Prioritize closing that gap with JH-029. To reduce ongoing task maintenance, keep scheduling and recovery with the Worker and D1 and investigate replaceable, subscription-backed inference under JH-092. Scheduled ChatGPT with authenticated MCP remains a fallback. [JH-061.1](docs/mcp-poc.md) stays open. JH-061.2 is paused pending research. No unattended D1 mutation or independent read-back through MCP has been demonstrated.

## 2026-12-17 - JH-093 Experience Library

Keep historical roles independent of prospective employer decisions. Preserve partial ISO dates and supplied experience IDs so a future compendium migration can reconcile evidence without guessing dates or renumbering records.

At roughly 45 expected notes, one private read on entry supports in-memory search across full narratives. This trades a larger initial response for keeping search text out of URLs and avoiding a second search index. The candidate’s evidence labels describe documentation quality. Caveats remain visible for both labels.

## 2026-12-17 - JH-094/JH-095 Experience changes

Use the existing UTC `updated_at` as the write guard. Edits, archives and restores compare the saved timestamp and archive state in SQL and advance the timestamp by at least one millisecond. Future writers must preserve this invariant. A single D1 batch returns the resulting notebook or the conflicting version for comparison. For this small library, returning the snapshot avoids a separate reload that could fail after a successful save.
