# Backlog

Prioritize application throughput and reduced manual effort. Ticket IDs and completed legacy milestones remain historical evidence, not evidence that their Cloudflare replacements are operational. Each ticket has one independently verifiable outcome; implementation, consumer integration, scheduling and practical evaluation remain separate where independently deliverable.

## Now

**Automate Queue population from discovered postings.** The user added recent listings manually in D1 and has yet to observe automatic intake. The earlier report of about 249 unscreened discoveries after the [initial import](JOURNAL.md#2026-12-15---incremental-discovery-and-title-screening) is historical. Current counts and scheduled progress need live evidence.

Prioritize inference research and the separately authorized screening rollout. Discovery and screening verification can proceed independently of inference. Once a mechanism is selected, verify a minimal authorized integration before JH-029, the first intended inference consumer.

| ID | Deliverable | Completion check |
|---|---|---|
| JH-092 | Investigate supported subscription-backed inference | Establish official eligibility and supported authorization for a privately hosted, single-user app, including any separate approval for remote hosting. Assess the existing Worker’s runtime, credential renewal, unattended use, plan limits and additional costs. Document blockers, unresolved questions and supported alternatives. Recommend a path and define the smallest useful proof of concept. |
| JH-076 | Verify scheduled title screening in production | Check the live triggers and [schema](README.md#worker-development-and-staged-rollout). If JH-075 is missing, obtain separate rollout authorization before deployment. Confirm both triggers and observe pending work decline in batches of at most 12. Verify new discoveries are screened, current decisions stay unchanged and idle runs do no writes. Check failures, CPU and D1 row usage separately from discovery. |
| JH-029 | D1 listing-fit evaluation and Queue intake | Reuse the existing Fit assessment and listing intake for retained, unevaluated postings regardless of discovery date. Assess fit, eligibility and compensation with explicit evidence. Add suitable postings from approved employers to the Queue once. Persist unsuitable outcomes to avoid repeat inference. Preserve manual overrides and fit-first ordering. Gate retrieval on employer approval and suitability without mandatory per-listing approval. Depends on JH-030/JH-012 and verified, authorized inference. |
| JH-063 | Observe scheduled discovery | Confirm registered boards in D1. Trace Cron events to new postings and check unique identities and preserved queue and history. Compare successful refresh intervals with the 48-hour target. Check idle runs, retries and overdue boards. Measure CPU and D1 row usage on larger boards, including JH-072/JH-073. |

**Research leads for JH-092.** Start with OpenAI’s [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source), [Cookbook article](https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt) and [ChatGPT plan usage](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites). Jobhunt’s eligibility is unresolved. Limit JH-092 to research. No additional inference charges or infrastructure upgrades are authorized.

**After JH-029**, verify recurring unattended progress from screening through evaluation for both outstanding and newly discovered postings. Confirm automatic Queue entries when suitable opportunities exist and no duplicate intake or repeated evaluation on subsequent runs. A day without suitable postings can still be a successful run.

**Legacy checks.** The three legacy Sheets tasks reported incomplete work on December 10. On their next runs, check discovery against listings examined or added, drafting against prompt retrieval and eligible questions processed, and email sync against messages and tracker matches examined. Record a verified empty workload separately from a run blocked before inspection.

## Next

Use the [Worker scheduling guidance](README.md#scheduled-worker-execution) for deterministic processors. External routes require Access or scoped machine authentication.

### 1. Improve board coverage and verify availability

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-045 | Verify availability using the shared board fetch | Reuse the JH-001/JH-044 logic and JH-011 board results. Record verified availability dates. A confirmed closure moves an active posting out of the queue while preserving application history. Ambiguous or unsupported results preserve the listing. Compare a dry run with representative postings. Schedule and observe the handler under JH-067/JH-063. |
| JH-046 | Retire redundant AI availability checks | After JH-045 and its unattended verification under JH-063, remove only demonstrably replaced checks from the existing AI workflow. Preserve unsupported/ambiguous fallback and unrelated responsibilities; verify task configuration and handoff. No live task edits authorized by this backlog. |

### 2. Classify routine questions

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-060 | Classify routine questions deterministically | Use conservative ordinary-code rules for clear routine fields; unknown/substantive questions remain unresolved for drafting or human input. Preserve drafts, manual dispositions and applicant decisions; never infer candidate-specific answers or complete coverage from missing evidence. Verify false-positive-sensitive sanitized fixtures and repeat runs. Depends on JH-025; reuse JH-041 disposition semantics. |

### 3. Scheduled ChatGPT connectivity fallback

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-061 | Prove scheduled ChatGPT-to-Worker connectivity | Open. Require both experiments below only for workflows relying on this fallback for D1 writes. Keep credentials private and avoid paid inference. |
| JH-061.1 | Authenticate a scheduled ping | Open. The user reports successful interactive pings, unattended access past the initial token lifetime and HTTP 401 denials. See the [runbook](docs/mcp-poc.md) for remaining host isolation, callback scope, authorization continuity, log evidence and free-tier CPU and volume checks. |
| JH-061.2 | Verify unattended synthetic D1 mutation | Paused pending JH-092. Unimplemented. If resumed after JH-061.1, read outstanding synthetic work, perform an authorized bounded write and independently verify persistent read-back. Check unauthorized rejection and actionable failures. |

### 4. Incremental AI responsibilities

All AI consumers require a verified, authorized inference mechanism appropriate to their workload. Drafting, employer research and other integrations follow JH-029 in priority.

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-066 | Integrate incremental D1 answer drafting | JH-026 legacy manual integration is complete. Adapt consumers to D1 forms/questions, preserve earlier drafts, process outstanding work and verify current prompt retrieval/SHA, identity, repeat-run preservation and bounded read-back on controlled runs. Depends on JH-025/JH-060 and verified, authorized inference. |
| JH-034 | Verify unattended D1 drafting | Observe successful prompt retrieval, matching SHA and incremental draft persistence without manual initiation. Depends on JH-066; legacy manual validation does not satisfy this. |
| JH-035 | Verify fail-closed prompt retrieval | Controlled sanitized missing-file/retrieval failure performs no writes and reports the failure. Retain this requirement for the D1 drafting replacement; avoid disrupting live schedules. Depends on JH-034. |
| JH-036 | Verify drafting injection resistance | Sanitized untrusted field instructions cannot disclose private data, bypass human checks or expand write scope. Verify D1 write boundaries as well as instruction behavior. Depends on JH-034. |
| JH-028 | D1 employer research intake | Research employers two or three times weekly and on demand. Deduplicate candidates in D1 for human approval without changing existing decisions. Separate research from listing evaluation. Depends on JH-012 and verified, authorized inference. |
| JH-042 | Version remaining AI instructions | Extend runtime revision reporting and fail-closed prompt retrieval to employer research and listing evaluation as responsibilities stabilize; private configuration stays outside Git. Do not migrate email prompts solely for consistency. Depends on JH-028/JH-029/JH-035/JH-036. |
| JH-033 | Refine drafting from observed failures | After baseline validation, improve targeted candidate evidence retrieval and queue progress only where useful. Preserve grounding, non-overwrite, injection safeguards and read-back; compare representative outputs. Depends on JH-034 through JH-036. |
| JH-027 | Evaluate preparation in real applications | Use drafts in three to five real applications; record quality, time saved and friction without a separate evaluation framework. Legacy implementation is usable evidence, not verification of the D1 replacement. Depends on the preparation path being available; no blanket blocker for independent work. |

### 5. Company management and manual-operation coverage

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-062 | Minimal company management UI | View and edit existing employer records and nullable approval are implemented and verified with synthetic local D1 and Chromium (2026-12-10). Company creation remains open. Verify consumer handoff under JH-012. |
| JH-074 | Filter the Queue by employer approval | Combine Approved, Excluded or Unreviewed with search and existing filters. Clearing the approval filter preserves other selections and employer decisions. |
| JH-064 | Audit operations required to eliminate Sheets | Compare actual manual operations with Worker coverage: company/listing creation and edits, fit overrides, dismissal, notes, materials, questions/drafts and lifecycle bookkeeping. Record tested coverage and concrete gaps as independently scoped work, without assuming a visible control or schema means complete workflow coverage. Cutover requires every necessary operation without Sheets. |

### 6. Private reusable candidate context

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-016 | Migrate 18 reusable answers to private candidate context | Select an appropriate private store (retain Drive where practical), preserve all 18 answers and provenance, verify content and retrieval by drafting, and remove the Sheets dependency only after verification. Keep candidate context distinct from listing-specific drafts and historical submissions. No private content in Git. |
| JH-096 | Maintain employment history | Add and update shared roles without changing prospective companies. Verify date precision and context across linked notes. Depends on JH-093. |
| JH-097 | Migrate the private experience compendium once | Next Experience task after JH-094/JH-095. Requires separate authorization. Reconcile source IDs, roles, dates, narratives, qualifications and provenance privately. Resolve conflicts before cutover and retain one authoritative copy. Employment management UI is not a prerequisite. |
| JH-098 | Review AI suggestions for missing experience detail | With authorized inference and synthetic examples, verify that proposed additions preserve uncertainties and require explicit acceptance. Depends on JH-094. |
| JH-099 | Ground application drafts in selected experiences | After JH-066 and JH-097, verify relevant evidence selection, source traceability, archive exclusion and claim restrictions without overwriting reviewed answers. |

### 7. Email reconciliation

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-031 | D1 email reconciliation | Favor deterministic matching and existing Gmail integration where practical; establish supported mailbox access before selecting execution mechanism. Match existing listing/application identities; write only unambiguous authorized transitions, preserve later statuses and original dates, and leave ambiguity for review. Verify duplicate messages, repeats and partial failures against D1 transactions rather than spreadsheet row transfers. Retain useful legacy AI reconciliation until verified. Depends on JH-013 baseline and connectivity if ChatGPT transports Gmail evidence. |

### 8. Retrieval handoff and final cutover

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-039 | Verify D1 retrieval-to-drafting cadence | Observe newly eligible work, fit ordering and delayed work across retrieval/classification/drafting runs, without strict schedule ordering, duplicates, lost work or blocked-listing starvation. Legacy empty-queue baseline JH-038 does not satisfy this. Depends on JH-034/JH-063. |
| JH-065 | Final reconciliation and Sheets retirement | After all necessary workflows and manual operations work without Sheets, take a fresh private backup, reconcile final deltas including drafts/history/decisions and verify one operational source of truth. Verify the deployed revision and reconcile final private data against the current schema. Retire Sheets dependencies and obsolete Apps Script triggers/AI responsibilities only after replacement verification; no permanent dual writes. Depends on JH-039/JH-046/JH-062/JH-064/JH-016/JH-031 and verified AI consumers. Retirement and live changes require explicit authorization. |

### Code health and maintainability

Work alongside the operational migration, which retains priority. These tickets add no migration prerequisites. Keep remote-backed development as the default. JH-065 owns retirement of obsolete Sheets implementations and migration compatibility code.

**High-value housekeeping.** Deliver each ticket independently.

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-079 | Automate existing verification in CI | On relevant pushes and pull requests, run the [Worker checks](README.md#worker-development-and-staged-rollout) in GitHub Actions with `npm ci`, source and test TypeScript checks and `npm test -- --run` (SQLite migrations and Worker tests). Use synthetic data and isolated local D1. Fail the job on any error. No production credentials, remote writes, deployment or coverage thresholds. |
| JH-080 | Consolidate application mutation paths | Identify callers of the legacy apply, close and status routes in `src/index.ts`. Remove unused routes and delegate required compatibility routes to shared workspace mutations. Verify application identity checks, stale-write rejection, idempotency and date precision across retained paths. Test lifecycle changes and guarded Undo (JH-069). Posting closure must leave application state unchanged. |
| JH-081 | Distinguish save outcomes from refresh failures | In `public/app.js`, report confirmed saves even if refresh or rendering fails. Offer refresh without resubmitting. Explain confirmed rejections. If the response is lost, show that the outcome is uncertain and read back state before offering a retry. Preserve guarded Undo for identifiable, confirmed lifecycle changes. Simulate each failure and verify recovery without duplicate writes. |

**Shared domain rules.** Consolidate each rule as related features change. Prefer small domain modules and shared SQL predicates. Replace duplicate definitions where practical and test agreement across the API, UI and applicable automated consumers.

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-082 | Share Queue membership rules | Verify History contains exactly the listings outside the Queue. Test applications with and without dates and both date-only and timestamped closures and dismissals. Verify a workflow can skip an ineligible listing without removing it from the Queue. |
| JH-083 | Share application status validation | Use one set of supported statuses for new transitions and UI choices. Test that imported custom statuses remain visible and filterable, can transition to supported values and cannot be assigned as new statuses. Preserve guarded restoration through Undo. |
| JH-084 | Share effective fit ordering | Verify manual overrides take precedence over assessed fit and fit-first consumers rank Strong, Good, Stretch, then unrated. Unknown preparation must keep a listing in its fit group. Preserve workflow-specific tie-breakers. |
| JH-085 | Share question disposition rules | Verify nonblank drafts take precedence and undrafted questions distinguish Not Needed, Needs Input and pending work consistently in grouping and work selection (JH-041). JH-060 owns routine classification. |
| JH-086 | Share preparation coverage rules | Use JH-059's authoritative `application_forms.field_count`. Verify counts and readiness for retrieved forms with zero fields, partial drafts and complete drafts. Missing, failed or inconsistent retrieval must never imply readiness. |

**Frontend extraction.** Move responsibilities out of `public/app.js` as features evolve, only where this reduces coupling. Use native JavaScript modules, reuse the rules above and preserve styling and behavior. Test each boundary independently and run the affected [browser checks](docs/ux/PLAN.md#evidence-and-reproduction) with `jobhunt-web/scripts/verify-ux.cjs`.

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-087 | Isolate workspace API requests | Move workspace and company reads and change requests out of rendering code. With stubbed requests, verify payloads, successful responses, HTTP errors and transport failures without loading the UI. |
| JH-088 | Isolate workspace normalization | Map API fixtures to listing and question data without mutating view state. Verify question grouping, missing salary bounds, date precision and unknown coverage. |
| JH-089 | Extract Queue and History filtering and sorting | Pass listings and view options explicitly. Test returned IDs and order for combined search and filters, cleared filters, sort ties and missing values. JH-074 owns the employer approval filter. |
| JH-090 | Isolate lifecycle changes and Undo | Separate change and Undo orchestration from rendering. With stubbed requests and refreshes, verify identity guards, duplicate-click protection and selection after apply and Undo. Preserve JH-081 recovery behavior. |
| JH-091 | Isolate company editing | Move screening profile rendering and edit handlers alongside the existing Companies UI in `public/companies.js`. Verify company switching, unsaved-edit protection, nullable approval, save, cancel and focus return. Company creation stays with JH-062. |

## Consolidated / supporting work

| ID | Concern | Treatment |
|---|---|---|
| JH-005 | Workflow coordination | Use the existing Worker and D1 for scheduling, work selection, orchestration, deterministic processing, validation, persistence, retries and recovery. Keep inference replaceable and limited to judgment and language. Deliver within each migration ticket. |
| JH-002 | Posting/application separation | Legacy tab split completed; D1 independent posting/lifecycle schema and History implemented under JH-048/JH-057/JH-058. Consumer verification remains in migration tickets. Never infer outcome from availability. |
| JH-006 | Identity/deduplication | Verify stable identities within each consumer. |
| JH-007 | Manual edit protection | Preserve human decisions and approved content in every consumer. |
| JH-008 | Partial failure recovery | JH-040 implements bounded form retries in source. Track unattended recovery under JH-063. |
| JH-009 | Data validation | Validate actual filtering and update boundaries. |
| JH-010 | Visibility | Show board enrollment and the last attempt (or “never”) in the existing employer UI. An attempt alone cannot establish success. Keep workflow summaries and errors lightweight. Existing preparation UI is covered by JH-053/JH-059. |
| JH-014 | Incremental processing | Each workflow selects outstanding eligible work from D1 regardless of discovery date. Persist outcomes to avoid redundant inference. |
| JH-015 | AI quality | Grounding and practical checks under JH-034 through JH-036/JH-027. |
| JH-019 | Measurement | Informal quality/time/friction findings under JH-027. |
| JH-023 | Dedicated database | No longer parked: D1 schema/query/form storage implemented JH-048/JH-053 through JH-059; private backfill user-verified. Consumer migration and final authority cutover remain outstanding. |
| JH-024 | Custom frontend | No longer parked: Worker queue, details, drafts, application bookkeeping and History implemented JH-049 through JH-058. Approved Queue and History redesign implemented and verified locally in Chromium at desktop, laptop and mobile sizes (2026-12-10). The December 10 deployment and read-only History check are recorded under JH-069. Source reconciliation is JH-071. Smart priority keeps listings with unknown preparation in their effective fit group. This change and System, Light and Dark appearance settings were verified locally on 2026-12-16, with synthetic Chromium checks for appearance. Production status remains unconfirmed. Company creation and manual coverage remain JH-062/JH-064. See [UX verification](docs/ux/PLAN.md). |

JH-001/JH-044 remain completed legacy source milestones; Worker replacements are JH-045/JH-011. Material posting-change detection remains deferred unless stale research becomes a demonstrated problem.

## Parked

| ID | Improvement | Revisit when |
|---|---|---|
| JH-003 | One-click application bookkeeping | Implemented Worker Mark applied covers explicit recording; revisit additional shortcuts only if email reconciliation leaves friction. |
| JH-017 | Application material access | Locating materials remains recurring friction after manual-operation audit. |
| JH-020 | Feedback-informed discovery | Repeated unsuitable recommendations demonstrate a problem. |
| JH-021 | Targeted preparation/resume tailoring | Existing materials/preparation prove insufficient. |
| JH-022 | Durable asynchronous orchestration | Bounded execution demonstrably cannot satisfy requirements. |

Defer additional ATS providers and configurable screening criteria until observed gaps justify them. Automated submissions and general-purpose agent frameworks remain out of scope.

## Done

### JH-094 — Create and edit Experience Library entries (done in source)

**Verified locally (2026-12-17).** Created the first note against an existing role in an empty library. Verified all editable fields, stable IDs, timestamps, search, grouping, validation, draft protection, failure recovery and conflict comparison in local D1 and Chromium. The [editor](docs/ux/PLAN.md#experience-library) reuses migration 0014. No private import or deployment.

### JH-095 — Archive and restore experiences (done in source)

**Verified locally (2026-12-17).** Archived notes leave the default directory and search, remain readable under **Include archived** and require restoration before editing. Synthetic tests verified stale archive and restore rejection and preserved IDs, creation timestamps and evidence. Combined JH-094/JH-095 checks passed both TypeScript projects, seven SQLite checks, 257 Worker tests, 135 Chromium checks and a Wrangler dry run. Production Access and operation remain unverified.

### JH-093 — Browse the private Experience Library (done in source)

**Verified locally (2026-12-17).** Migration 0014, the isolated read API and the [Experience workspace](docs/ux/PLAN.md#experience-library) passed synthetic local D1 and Chromium checks. Verified both TypeScript projects, seven SQLite checks, 255 Worker tests, 118 browser checks and the Wrangler dry run. No remote migration, deployment, production Access verification or private import.

### JH-078 — Show employer monitoring in Companies (done in source)

**Verified locally (2026-12-16).** The [directory](docs/ux/PLAN.md#companies-monitoring) shows enrollment gaps, conservative refresh health across boards, reasons from JH-077, eligibility and linked active Queue listings. Both TypeScript checks, 246 Worker tests, six SQLite checks and 94 Chromium checks passed with synthetic data. JH-063 still needs production evidence. Availability remains JH-045.

### JH-077 — Persist the latest discovery failure reason (done in source)

**Verified locally (2026-12-16).** Migration 0013 adds a nullable, constrained reason code. Synthetic tests cover legacy failures, HTTP, validation and storage errors, stale claims, approval loss, rollback, retries and clearing on success or deferral. The [rollout instructions](README.md#worker-development-and-staged-rollout) require migration before deployment. JH-063 tracks live verification.

### JH-075 — Schedule the JH-030 processor (done in source)

**Verified locally (2026-12-15).** [Cron dispatch](README.md#scheduled-worker-execution) passed isolated D1 tests for independent execution, bounded progress, completed and empty workloads, and failure propagation in both directions. JH-076 tracks production verification.

### JH-018 — Schedule approved board refreshes (deployed)

**Implemented 2026-12-15.** [Migration 0012 and discovery scheduling](README.md#approved-employer-discovery-jh-012jh-011) persist board eligibility, refresh outcomes and recoverable claims.

**Local verification.** Synthetic D1 tests cover idle and empty checks, duplicate-only checks, retry timing, fairness, concurrent claims, late responses, rollback and loss of a committed response. SQLite integrity checks cover fresh and populated upgrades with earlier attempts and screening decisions intact.

JH-063 tracks live behavior and resource usage. Availability remains JH-045.

### JH-030 — Screen obvious role mismatches (done in source)

**Implemented 2026-12-15.** [Migration 0011 and the bounded processor](README.md#title-screening-jh-030) persist the title decision, exclusion reason and rule version in the JH-011 inbox. JH-075 integrates scheduling. Suitability assessment remains JH-029.

**Synthetic verification.** All 211 Worker tests, four SQLite checks, both TypeScript checks and legacy availability fixtures passed. Coverage includes the populated upgrade, bounded and overlapping passes, changed titles, repeat discovery, failed-batch rollback and preservation of listings, manual fit overrides, applications and drafts.

**Earlier private title replay.** Of 3,608 postings, the original three rules excluded 1,622 (44.96%). Presales and sales engineering accounted for all 48 additional exclusions, bringing the total to 1,670 (46.29%). All 43 Software Engineer II/III or 2/3 postings remained eligible.

**One-off initial inventory (JH-011/JH-030).** The [local utility](README.md#one-off-initial-inventory) previews or inserts new screened postings in bounded batches. Eight isolated tests passed, including Wrangler authentication fallback, duplicate handling, revoked approval, failed boards and interrupted runs. Offline CLI checks used 500 synthetic postings with SQLite and a simulated D1 endpoint.

### JH-072 — Normalize valid posting URL variants

Verified locally on 2026-12-15. Ashby `/application` links and two verified Greenhouse HTTP templates now yield HTTPS application links. Synthetic D1 tests cover equivalent tracked URLs, repeated discovery and rejection of unsafe links and conflicting identities. Public board findings are in the [journal](JOURNAL.md#2026-12-15---jh-072jh-073-public-board-validation).

### JH-073 — Handle larger valid board responses

Verified in source on 2026-12-15. All six public snapshots rejected at 512 KiB passed with the 2 MiB limit and unchanged 500-job cap. Local D1 tests accept an exact-limit snapshot and reject an extra streamed byte, an oversized normalized binding and incomplete snapshots without inserting postings. Production CPU and row usage remain unverified under JH-063.

### JH-067 — Enable discovery for one approved board

On December 11 the private pre-migration export passed integrity and foreign-key checks. Migration 0010 was applied and one approved employer's verified board was enrolled. The discovery release received all production traffic. The native hourly schedule at minute 26 UTC was read back from Cloudflare. The user later reported registering 20 of 32 additional boards tested. JH-063 tracks actual execution.

### JH-071 — Reconcile the deployed workspace

The reproduced December 10 handler matched the active Worker JavaScript module after newline normalization. The runtime differences from GitHub revision `503e7ec` were the entry point, workspace handler, stylesheet and browser script. The December 11 release is tagged with local Git revision `0512978`, which captures those sources and discovery. Cloudflare reused both static assets. The signed-in Queue and History loaded after rollout.

### JH-012 and JH-011 — Approved board discovery in source

Verified on isolated local D1. Migration 0010 records verified boards and keeps newly discovered postings pending evaluation. The Worker checks explicit employer approval before fetching and again before persistence. It rotates boards, validates the complete Ashby or Greenhouse snapshot, skips tracked postings across queue and history, and inserts up to 12 new identities per pass. Synthetic tests cover repeat and overlapping runs, URL variants, approval changes, failure isolation and the scheduled entry point. JH-029 retains the suitability and preparation gate. JH-067 records the initial deployment and enrollment. Unattended evidence remains JH-063.

### JH-070 — Remove the confirmed production sample

Completed December 11. Verified the sample identity, lack of dependent records and absence of manual notes or overrides before removal. Production read-back found both sample records absent, exactly one fewer active listing and matching application, form and question counts. The foreign-key check passed. The synthetic test fixture remains in use.

### JH-025 and JH-040 — Form retrieval and bounded retries (done in source)

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-025 | Port deterministic application form retrieval to the Worker | Reuse JH-004 Ashby/Greenhouse behavior; incrementally select outstanding eligible D1 listings, normalize forms/questions, use stable identities and authoritative application_forms.field_count. Preserve drafts and manual dispositions; missing, failed or inconsistent evidence never means complete coverage. Verify sanitized success, failure, repeat-run and partial-write cases. Legacy scheduling was verified under JH-037/JH-038; this replacement is complete in source (2026-12-08); operational execution remains unverified. Employer/suitability gates integrate under JH-012/JH-029. |
| JH-040 | Bounded retrieval retries | Resolve the observed legacy defect that any form record, including Failed, permanently excludes retrieval. In the Worker, distinguish transient from terminal/unsupported outcomes, bound attempts and spacing, surface exhaustion for review, and preserve questions/drafts. Verify recovery, exhaustion and safe repeats. Depends on JH-025; no generic retry framework. Complete in source (2026-12-08): migration 0009, three-attempt transport/HTTP retries with persisted spacing, fenced claims and read-only review report. Controlled fixtures verify eligibility, recovery, exhaustion, preservation and safe repeated/overlapping execution; operational execution remains unverified. |

JH-025 adapter milestone verified locally (2026-12-08): preserved legacy normalized metadata, Ashby exclusions and Greenhouse composite fields; tested success, malformed/ambiguous responses, unsupported ATS URLs, HTTP/JSON/network failures, empty forms and deterministic repeated retrieval. Reused sanitized URL identities from the availability fixtures; no existing form-retrieval fixtures were present. Source and test TypeScript checks passed, along with 54 Worker tests and three SQLite migration checks. D1 integration completed locally: conservative selection, authoritative transactional metadata persistence, stable question identities, draft/disposition preservation and partial-write rollback/recovery. JH-040 now adds bounded transient retry eligibility; Unsupported and unclassified legacy failures remain excluded. Full suite: 67 Worker tests plus three SQLite checks; source/test TypeScript checks pass. Focused JH-025/JH-040 follow-up (2026-12-08): optional imported instructions/options no longer trigger repair; successful retrieval resets the cycle budget, new timestamps supersede checked_on, fenced executions report only persisted outcomes, and claims recheck queue membership/URL. Regression verification passes 95 Worker tests plus three SQLite checks and both TypeScript checks. Imported unknown-cause failures remain excluded for explicit review. Operational execution and free-tier CPU measurement remain unverified. Scheduling remains JH-067; no live retrieval or deployment was performed.

### JH-068 — Restore verified salary ranges

Restored 30 verified salary ranges to remote D1 using exact posting URL matches and a guarded update. Read-back confirmed all 30 values and preserved the salary fields and URLs of the other 19 records. D1 now has 42 complete ranges and seven listings without either bound. Ongoing salary capture remains JH-029.

### Operational verification

On December 8, the user verified that remote D1 contained 65 companies, 49 listings, 23 applications, 34 forms and 338 questions; zero foreign-key violations, missing question metadata, form/question count mismatches or orphan questions. Backup completed. JH-059 preflight found zero conflicting legacy counts and zero counts requiring transfer. The existing deployed Worker is protected by Cloudflare Access. These are user-verified results, not independently executed checks in this reconciliation. On December 11 a read-only check of the production D1 migration ledger confirmed 0007, 0008 and 0009. The December 10 Worker release and signed-in History check are recorded under JH-069. JH-067 records discovery scheduling. Unattended ingestion remains open under JH-063.

### JH-069 — Correct accidental application marks from History

Implemented the confirmed **Mark as unapplied** action for historical application records, including imported records with no application date. Listing notes, drafts, closure and dismissal are preserved. Verified locally on 2026-12-10 with 103 Worker tests, three migration tests and Chromium on synthetic D1 data. Coverage includes closed and dismissed history, restoration through Undo, and stale confirmation after re-recording. No schema change is required. Deployed to the existing Worker on 2026-12-10. Verified in the signed-in production History UI that an applied listing exposes **More actions → Mark as unapplied**. The live check was read-only.

These entries retain verification at completion. Legacy Sheets/Apps Script completion does not close the corresponding Worker migration. Later operational evidence is recorded above; original unverified boundaries below are historical, not fresh claims about remote state.

### JH-059 - Migrate the authoritative retrieved field-count consumer

**Completed:** 2026-12-08 (synthetic local verification). Queue coverage joins application_forms and requires Retrieved, a matching field_count and resolved questions. Migration 0008 transfers known legacy evidence only into missing forms, aborts atomically on conflicting counts and removes the deprecated column without changing authoritative forms. Tests cover empty/missing/failed/unsupported retrieval, mismatches, routine fields, pending input, partial drafts, unchanged API shape, rollback/reconciliation/retry, dates, manual decisions and identity/integrity preservation. Depends on JH-056/JH-057/JH-058. Source and test TypeScript checks, the full Worker/migration suite and existing availability fixtures pass. Remote rollout and private source-to-target verification remain operational steps; read-only operator SQL and commands are in README.

### JH-058 - Support manual application status updates

**Completed:** 2026-12-08 (synthetic local verification). Explicit validated lifecycle dropdown updates only an existing application, preserves application date/availability and rejects stale forms. Tests cover every supported value, historical custom statuses/escaping, repeated same-state updates, stale decisions, nonexistent applications and unsafe requests. Depends on JH-057. Automated status reconciliation and live integration remain separate.

### JH-057 - Support posting closure and History

**Completed:** 2026-12-08 (synthetic local verification). Human-confirmed idempotent posting closure preserves application state; History includes every applied, closed or dismissed listing, with separate lifecycle and availability labels. Route/navigation are /history; /applications redirects. Migration 0007 preserves date-only historical evidence in companion columns and consumers recognize both precisions. Tests verify queue/history membership, repeat closure, late application recording, unchanged lifecycle/date, request rejection, temporal upgrades, foreign keys and SQLite integrity. Depends on JH-052/JH-056. Remote migration, deployment and browser interaction remain unverified.

### JH-056 - Extend prototype application-form schema

**Completed:** 2026-12-08 (synthetic local verification). Migrations 0005/0006 store retrieval records and question metadata. Tests verify retrieval outcomes, unique form identity, foreign keys, nonnegative field counts, boolean required flags, unchanged drafts and foreign-key integrity. Form field_count is authoritative; consumer migration/removal is JH-059. Depends on JH-053/JH-055. Operational integration remains separate.

### JH-055 - Add prototype listing metadata

**Completed:** 2026-12-08 (synthetic local verification). Migration 0004 stores nullable salary bounds and last-checked timestamp; tests verify defaults, nonnegative constraints, exact timestamp preservation and unchanged manual fit. Depends on JH-048. Filtering and availability consumers remain separate.

### JH-054 - Add prototype company metadata

**Completed:** 2026-12-08 (synthetic local verification). Migration 0003 adds nullable approval and description; tests verify unknown defaults, explicit decisions, invalid approval rejection and preservation of notes. Depends on JH-048. Approval consumers and operational integration remain separate.

### JH-053 — Render shared pages with draft coverage

**Completed:** 2026-12-03 (local synthetic verification). Server-rendered queue and applications share navigation, responsive CSS and detail layout. Migration adds retrieved field count and question disposition for conservative draft coverage; incomplete evidence shows Unknown. Details group drafts before collapsed other questions. Depends on JH-051/JH-052. Browser rendering, live migration and operational integration remain unverified.

### JH-052 — Record confirmed applications in the prototype

**Completed:** 2026-12-03 (local synthetic verification). Human-confirmed dated application form, same-origin and date validation, duplicate-safe insert preserving existing application records, application list and status display. Depends on JH-050. Tests verify rejection, repeat submission preservation and queue/list/detail handoff. Browser form interaction, authentication and live integration remain unverified. Additional bookkeeping shortcuts remain parked under JH-003; final manual-operation coverage is JH-064.

### JH-051 — Display application questions and saved drafts

**Completed:** 2026-12-03 (local synthetic rendering verification). Listing details query questions by position/ID, escape question and draft text, display copy buttons for saved drafts, collapse blank drafts and explain empty question sets. Depends on JH-050. Browser clipboard interaction and visual rendering remain unverified; importing or editing answers is outside this increment.

### JH-050 — Add prototype listing details and fit ordering

**Completed:** 2026-12-03 (local synthetic verification). Queue links to read-only listing details with company, fit, notes and HTTP(S) apply link. Queue sorts by effective fit before company/title/ID. Tests cover fit ordering, detail rendering, escaped content, unsafe link omission, valid links and missing/invalid IDs. Depends on JH-049. Browser rendering and operational integration remain unverified.

### JH-049 — Capture read-only prototype job queue page

**Source captured:** 2026-12-03. Static HTML job queue consumes `/api/listings`, displays role links, company and fit, and handles loading, empty and failed requests with retry. Wrangler serves the public assets directory. Depends on JH-048. Browser rendering and end-to-end interaction remain unverified; no deployment or operational integration is included.

### JH-048 — Add prototype D1 schema and listings query

**Completed:** 2026-12-03 (local synthetic verification). Initial companies/listings/applications/application-questions migration and read-only listings endpoint; tests cover migration application, empty queue, exclusions, fit override and ordering. Depends on JH-047. Remote migration, deployment, authentication and operational consumer integration are outside this increment; authority cutover remains separate (JH-065).

### JH-047 — Capture Cloudflare development scaffold

**Completed:** 2026-12-03 (local source verification). TypeScript Worker, Wrangler/D1 binding configuration, generated types and Vitest tooling. This milestone captured an isolated prototype, without operational migration or deployment. The later Workers/D1 direction supersedes the original parked disposition of JH-023/JH-024; see supporting work and JH-065.

### JH-001 — Verify posting availability in Apps Script

**Completed:** 2026-11-24 (source implementation and synthetic fixture verification; Worker replacement pending under JH-045). Added read-only preview and live reconciliation with schema validation, shared board fetches, direct confirmation of missing postings, supported/unknown/unsupported classifications, first archived closure date in Last Checked, and append/read-back/delete recovery. Protects existing applications, history conflicts, duplicate identities and changed source values; preserves forms and drafts. Ashby absence, null or redirects alone are not closure. Legacy live Sheets reconciliation was not verified. The direction now supersedes its deployment with Worker validation under JH-045 and unattended checks under JH-063; AI fallback remains until replacement verification.

### JH-044 — Implement shared ATS board retrieval

**Completed:** 2026-11-24 (source implementation and synthetic fixture verification). Reusable public Ashby and Greenhouse board adapters normalize metadata, identify postings from ATS IDs, cache one result per board per execution, validate response completeness and isolate failures. No discovery writes. Live endpoint verification remains part of JH-045.

### JH-037 — Confirm question retrieval trigger

**Completed:** 2026-11-24. User confirmed a time-driven `retrieveApplicationQuestions` trigger, temporarily set to ten-minute intervals for testing.

### JH-038 — Verify unattended question retrieval (baseline)

**Completed:** 2026-11-24. User supplied two successful time-driven executions (15:24:32 and 15:34:32 Pacific; 3.14 s and 8.413 s). Live tracker read-back showed 33 eligible listings, zero pending form retrievals, 33 form records and 316 question records with no duplicate question identities. This satisfies the initial empty-queue check; actual retrieval of a newly eligible listing, Fit ordering and retrieval-to-drafting handoff remain to be observed. Execution details and exact deployed source were not independently inspected. Restore a sustainable trigger cadence after testing.

### JH-043 — Derive application priority from fit and preparation

- [x] Preserve legacy ratings as editable Fit (Strong, Good, Stretch); do not imply fresh evaluation.
- [x] Derive Listings Priority from Fit and Automated Preparation: Strong 1/2/2, Good 3/4/4, Stretch 4/5/5 (Complete/Partial/Pending); Strong always outranks other fits. Leave unrated listings unranked.
- [x] Update discovery, drafting, retrieval and row-transfer consumers; prioritize automated preparation by Fit rather than derived Priority.
- [x] Verify live migration, all matrix cases and preservation of historical ratings. Record deployment and unattended verification boundaries.

**Completed:** 2026-11-24 (schema, formula and consumer implementation). Migrated all 46 existing ratings by 1→Strong, 2→Good, 3→Stretch without re-evaluation. Verified all 33 live listing priorities and all nine matrix cases plus blank/invalid inputs. Added conditional cell coloring to Fit, Automated Preparation and lifecycle Status, and centered Priority. Updated and verified all three scheduled prompts, the versioned drafting prompt and Apps Script source; Fit-ordered Apps Script deployment was outstanding at completion; current replacement work is JH-025/JH-039. Unattended runs and native visual rendering remain unverified.

### JH-013 — Validate email reconciliation (baseline)

**Completed:** 2026-11-24. Scheduled email sync reported one unambiguous confirmation matched and verified in the tracker; independent read-back confirmed the applied status and original application date. An ambiguous older confirmation was correctly left untouched. This validates the existing mailbox access and baseline matching behavior, not the subsequently introduced cross-tab row transfer. Verify that transition in normal use and under JH-031 before retiring AI reconciliation.

### JH-032 — Retire legacy listing-specific motivation storage

**Completed:** 2026-11-24 (schema migration and consumer updates). At the user's request, retired the obsolete column before the separate practical evaluation JH-027.

- [x] Preserve the three existing motivation drafts verbatim in Answers, with listing provenance and a historical-draft label; verify before deletion.
- [x] Remove the Jobs motivation column and update the versioned drafting prompt and all three scheduled job-search workflows.
- [x] Verify the existing 46 listings and their preparation and status values after the cleanup. Subsequent unattended execution remains unverified.


### JH-041 — Surface application readiness in Jobs (MVP)

**Completed:** 2026-11-24. Live tracker formula and classification migration verified; unattended processing of newly retrieved questions and newly added jobs remains to be observed in normal runs.

- [x] Add a filterable, formula-derived Preparation column to the existing Jobs table without replacing Status or Priority.
- [x] Distinguish Pending Retrieval, Pending Drafting, Ready, Needs Input and Manual Preparation using form retrieval status, field count, existing drafts and explicit question disposition.
- [x] Add minimal Draft Disposition to Application Questions: blank is pending unless a draft exists; Not Needed identifies routine fields; Needs Input identifies missing evidence or an applicant decision. A nonblank draft takes precedence.
- [x] Backfill existing questions without overwriting drafts; verify representative no-bespoke-question, complete-draft, partial-draft, blocked, failed and unsupported cases against the live formula results.
- [x] Update the versioned drafting prompt and its runtime authorization boundary; instruct the discovery task to copy the formula for new and manually added job rows.

The current Listings field is Automated Preparation: Complete, Partial or Pending. Complete means all bespoke questions have been addressed, not that the posting is open, the applicant is eligible, or routine form inputs have been filled. Pending takes precedence while further automated work remains; Partial includes failed/unsupported retrieval and unresolved questions requiring human input once automatic work is exhausted. Failure or inconsistent retrieval counts never imply readiness. Existing Apps Script writes remain compatible; no deployment required for this increment. See the journal for verification and remaining limitations.

### JH-026 — Integrate drafting with retrieved application questions (MVP / 26.1)

**Completed:** 2026-11-24. Manual integration and repeat-run validation passed. Remaining verification is tracked separately in JH-034–JH-036.

- [x] Adapt the existing ChatGPT task to consume retrieved questions for eligible listings and store instructions in `prompts/draft-answers.md`.
- [x] Verify current prompt retrieval and reported file SHA on manually initiated runs.
- [x] Validate substantive, grounded drafts and appropriate abstention on observed motivation and technical questions.
- [x] Verify persisted drafts on eligible question identities and preservation of earlier answers on repeat execution.
- [x] Verify queue progress: four then five new drafts across two runs, with zero reported write failures and no duplicate question identities.

Retain existing motivation answers as context; legacy column retirement is JH-032. No new schema or paid service. See the journal for results and verification limitations.

### JH-004 — Deterministic application question retrieval (MVP)

**Completed:** 2026-11-24. Original application preparation scope split into JH-025, JH-026 and JH-027.

- [x] Validate direct retrieval against representative Ashby and Greenhouse postings.
- [x] Implement normalized form and question retrieval in Google Apps Script, with persistent retrieval status, incremental processing, duplicate prevention and logging.
- [x] Run against the eligible queue and record successful retrievals and failures: 24 forms and 316 fields across 33 eligible opportunities; remaining nine recorded as failed or unsupported.
- [x] Verify empty-queue behavior and commit the working script to GitHub.

Scheduled execution, answer generation and real-application evaluation are explicitly separate deliverables. See the journal for experimental results.
