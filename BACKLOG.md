# Backlog

Prioritize application throughput and reduced manual effort. Ticket IDs and completed legacy milestones remain historical evidence, not evidence that their Cloudflare replacements are operational. Each ticket has one independently verifiable outcome; implementation, consumer integration, scheduling and practical evaluation remain separate where independently deliverable.

## Now

JH-054 through JH-059 are complete in source with recorded synthetic local verification. Workers and D1 are the intended operational system; automation cutover is incomplete. JH-025 is complete in source: bounded D1 retrieval integration and synthetic recovery/preservation tests pass. JH-040 bounded retries are complete in source with synthetic local verification; scheduling remains JH-067. No live automation, migration or deployment is authorized by development work.

**Operational evidence (user-verified, 2026-12-08):** remote D1 contains 65 companies, 49 listings, 23 applications, 34 forms and 338 questions; zero foreign-key violations, missing question metadata, form/question count mismatches or orphan questions. Backup completed. JH-059 preflight found zero conflicting legacy counts and zero counts requiring transfer. The existing deployed Worker is protected by Cloudflare Access. These are user-verified results, not independently executed checks in this reconciliation. Application of migrations 0007/0008 and deployment of the new Worker remain unconfirmed.

## Next

Delivery order below is the target sequence, not a blanket dependency on unrelated operational checks. Preserve existing drafts, human decisions, private data and application history. Use the existing Worker, native Cron Triggers and D1; bound incremental batches after checking current free-tier CPU, subrequest, D1 and scheduling limits. No additional Workers, Queues, Durable Objects, paid LLM APIs or orchestration frameworks without demonstrated need. Internal scheduled handlers need no external endpoint or separate Access application; external routes require Access or scoped machine authentication.

### 1. Deterministic form retrieval and bounded retries

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-025 | Port deterministic application form retrieval to the Worker | Reuse JH-004 Ashby/Greenhouse behavior; incrementally select outstanding eligible D1 listings, normalize forms/questions, use stable identities and authoritative application_forms.field_count. Preserve drafts and manual dispositions; missing, failed or inconsistent evidence never means complete coverage. Verify sanitized success, failure, repeat-run and partial-write cases. Legacy scheduling was verified under JH-037/JH-038; this replacement is complete in source (2026-12-08); operational execution remains unverified. Employer/suitability gates integrate under JH-012/JH-029. |
| JH-040 | Bounded retrieval retries | Resolve the observed legacy defect that any form record, including Failed, permanently excludes retrieval. In the Worker, distinguish transient from terminal/unsupported outcomes, bound attempts and spacing, surface exhaustion for review, and preserve questions/drafts. Verify recovery, exhaustion and safe repeats. Depends on JH-025; no generic retry framework. Complete in source (2026-12-08): migration 0009, three-attempt transport/HTTP retries with persisted spacing, fenced claims and read-only review report. Controlled fixtures verify eligibility, recovery, exhaustion, preservation and safe repeated/overlapping execution; operational execution remains unverified. |

JH-025 adapter milestone verified locally (2026-12-08): preserved legacy normalized metadata, Ashby exclusions and Greenhouse composite fields; tested success, malformed/ambiguous responses, unsupported ATS URLs, HTTP/JSON/network failures, empty forms and deterministic repeated retrieval. Reused sanitized URL identities from the availability fixtures; no existing form-retrieval fixtures were present. Source and test TypeScript checks passed, along with 54 Worker tests and three SQLite migration checks. D1 integration completed locally: conservative selection, authoritative transactional metadata persistence, stable question identities, draft/disposition preservation and partial-write rollback/recovery. JH-040 now adds bounded transient retry eligibility; Unsupported and unclassified legacy failures remain excluded. Full suite: 67 Worker tests plus three SQLite checks; source/test TypeScript checks pass. Focused JH-025/JH-040 follow-up (2026-12-08): optional imported instructions/options no longer trigger repair; successful retrieval resets the cycle budget, new timestamps supersede checked_on, fenced executions report only persisted outcomes, and claims recheck queue membership/URL. Regression verification passes 95 Worker tests plus three SQLite checks and both TypeScript checks. Imported unknown-cause failures remain excluded for explicit review. Operational execution and free-tier CPU measurement remain unverified. Scheduling remains JH-067; no live retrieval or deployment was performed.

### 2. Conservative routine-question classification

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-060 | Classify routine questions deterministically | Use conservative ordinary-code rules for clear routine fields; unknown/substantive questions remain unresolved for drafting or human input. Preserve drafts, manual dispositions and applicant decisions; never infer candidate-specific answers or complete coverage from missing evidence. Verify false-positive-sensitive sanitized fixtures and repeat runs. Depends on JH-025; reuse JH-041 disposition semantics. |

### 3. Shared ATS discovery, filtering and availability

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-011 | Approved-employer ATS discovery in Workers | Port JH-044 shared Ashby/Greenhouse board adapters; fetch each board once per execution for discovery and availability, validate completeness and isolate failures. Normalize stable ATS identities and persist new D1 listings without duplicates or overwriting decisions. New postings await evaluation. Verify repeats and bounded batches. Depends on JH-012 approval consumer; additional ATS platforms deferred. |
| JH-012 | Integrate explicit employer approval | Nullable approval schema is complete under JH-054; employer approval backfill is user-reported complete, with no inference from legacy Target/Consider labels. Remaining: gate discovery/preparation consumers on explicit approval, preserve exclusions and decisions, and verify gate changes. Human editing UI is JH-062; schema/backfill completion does not imply UI or consumer completion. |
| JH-030 | Filter obvious D1 listing mismatches | Apply reliable structured constraints before AI evaluation; uncertain cases stay eligible for judgment. Preserve overrides and record enough evidence to review exclusions. Depends on JH-011. |
| JH-045 | Port and validate availability reconciliation | Reuse JH-001/JH-044 logic in the existing Worker and shared board fetches. Verify representative live dry-run classifications, no false closures in reviewed sample, isolated failures and safe repeats. Closure updates posting evidence only, never application outcomes; ambiguous/unsupported responses remain unchanged. Scheduling/unattended verification is JH-063; live work needs separate authorization. |
| JH-046 | Retire redundant AI availability checks | After JH-045 and its unattended verification under JH-063, remove only demonstrably replaced checks from the existing AI workflow. Preserve unsupported/ambiguous fallback and unrelated responsibilities; verify task configuration and handoff. No live task edits authorized by this backlog. |

### 4. Authenticated scheduled ChatGPT connectivity proof

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-061 | Prove scheduled ChatGPT-to-Worker connectivity | Establish that a scheduled ChatGPT task can authenticate to a narrowly scoped Worker route, read outstanding sanitized work and perform an authorized bounded write/read-back. Verify unattended credentials/access behavior, rejection of unauthorized requests and actionable failures. Keep secrets private; existing browser Access protection alone does not prove machine connectivity. No paid LLM API. Failure informs architecture before dependent AI migration. |

### 5. Incremental AI responsibilities

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-029 | D1 listing-fit evaluation | Migrate existing judgment workflow to outstanding D1 postings; evaluate fit, eligibility and compensation with explicit evidence. Preserve manual fit overrides; integrate employer/suitability gates into retrieval without mandatory per-listing approval. Use existing fit-first ordering rather than inventing a new priority system. Depends on JH-030/JH-012/JH-061. |
| JH-066 | Integrate incremental D1 answer drafting | JH-026 legacy manual integration is complete. Adapt consumers to D1 forms/questions; preserve earlier drafts, process outstanding work and verify current prompt retrieval/SHA, identity, repeat-run preservation and bounded read-back on controlled runs. Depends on JH-061/JH-025/JH-060. |
| JH-034 | Verify unattended D1 drafting | Observe successful prompt retrieval, matching SHA and incremental draft persistence without manual initiation. Depends on JH-066; legacy manual validation does not satisfy this. |
| JH-035 | Verify fail-closed prompt retrieval | Controlled sanitized missing-file/retrieval failure performs no writes and reports the failure. Retain this requirement for the D1 drafting replacement; avoid disrupting live schedules. Depends on JH-034. |
| JH-036 | Verify drafting injection resistance | Sanitized untrusted field instructions cannot disclose private data, bypass human checks or expand write scope. Verify D1 write boundaries as well as instruction behavior. Depends on JH-034. |
| JH-028 | D1 employer research intake | Scheduled ChatGPT research two or three times weekly plus ad hoc; deduplicate candidates in D1 for human approval without changing existing decisions. Separate research from listing evaluation. Depends on JH-061/JH-012. |
| JH-042 | Version remaining AI instructions | Extend runtime revision reporting and fail-closed prompt retrieval to employer research and listing evaluation as responsibilities stabilize; private configuration stays outside Git. Do not migrate email prompts solely for consistency. Depends on JH-028/JH-029/JH-035/JH-036. |
| JH-033 | Refine drafting from observed failures | After baseline validation, improve targeted candidate evidence retrieval and queue progress only where useful. Preserve grounding, non-overwrite, injection safeguards and read-back; compare representative outputs. Depends on JH-034 through JH-036. |
| JH-027 | Evaluate preparation in real applications | Use drafts in three to five real applications; record quality, time saved and friction without a separate evaluation framework. Legacy implementation is usable evidence, not verification of the D1 replacement. Depends on the preparation path being available; no blanket blocker for independent work. |

### 6. Company management and manual-operation coverage

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-062 | Minimal company management UI | View/add/edit companies and explicit approval in the existing authenticated Worker UI, preserving decisions and rejecting stale writes. Verify consumer handoff under JH-012. No separate frontend infrastructure. |
| JH-064 | Audit operations required to eliminate Sheets | Compare actual manual operations with Worker coverage: company/listing creation and edits, fit overrides, dismissal, notes, materials, questions/drafts and lifecycle bookkeeping. Record tested coverage and concrete gaps as independently scoped work, without assuming a visible control or schema means complete workflow coverage. Cutover requires every necessary operation without Sheets. |

### 7. Private reusable candidate context

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-016 | Migrate 18 reusable answers to private candidate context | Select an appropriate private store (retain Drive where practical), preserve all 18 answers and provenance, verify content and retrieval by drafting, and remove the Sheets dependency only after verification. Keep candidate context distinct from listing-specific drafts and historical submissions. No private content in Git. |

### 8. Email reconciliation

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-031 | D1 email reconciliation | Favor deterministic matching and existing Gmail integration where practical; establish supported mailbox access before selecting execution mechanism. Match existing listing/application identities; write only unambiguous authorized transitions, preserve later statuses and original dates, and leave ambiguity for review. Verify duplicate messages, repeats and partial failures against D1 transactions rather than spreadsheet row transfers. Retain useful legacy AI reconciliation until verified. Depends on JH-013 baseline and connectivity if ChatGPT transports Gmail evidence. |

### 9. Unattended execution and final cutover

| ID | Deliverable | Acceptance criteria / dependencies |
|---|---|---|
| JH-067 | Configure native deterministic scheduling | After separately authorized rollout and current free-tier limit review, configure Cron Triggers in the existing Worker for implemented bounded retrieval/board handlers. Verify configuration and handler selection; internal scheduling needs no public route. Depends on JH-025/JH-040/JH-060/JH-011/JH-030/JH-045; individual workflows may be scheduled independently when ready. |
| JH-063 | Verify unattended deterministic execution | Observe bounded progress, isolated failures, safe repeats, recovery and actionable summaries across actual unattended runs. Depends on JH-067; configuration alone does not satisfy verification. |
| JH-039 | Verify D1 retrieval-to-drafting cadence | Observe newly eligible work, fit ordering and delayed work across retrieval/classification/drafting runs, without strict schedule ordering, duplicates, lost work or blocked-listing starvation. Legacy empty-queue baseline JH-038 does not satisfy this. Depends on JH-034/JH-063. |
| JH-065 | Final reconciliation and Sheets retirement | After all necessary workflows and manual operations work without Sheets, take a fresh private backup, reconcile final deltas including drafts/history/decisions and verify one operational source of truth. Confirm 0007/0008 and matching Worker rollout separately. Retire Sheets dependencies and obsolete Apps Script triggers/AI responsibilities only after replacement verification; no permanent dual writes. Depends on JH-039/JH-046/JH-062/JH-064/JH-016/JH-031 and verified AI consumers. Retirement and live changes require explicit authorization. |

## Consolidated / supporting work

| ID | Concern | Treatment |
|---|---|---|
| JH-005 | Workflow coordination | Supersedes Sheets/Apps Script coordination with D1-backed incremental work in the existing Worker. Deterministic orchestration, validation and state updates use code; scheduled ChatGPT handles judgment/language only. Delivered within each migration ticket, no separate engine. |
| JH-002 | Posting/application separation | Legacy tab split completed; D1 independent posting/lifecycle schema and History implemented under JH-048/JH-057/JH-058. Consumer verification remains in migration tickets. Never infer outcome from availability. |
| JH-006 | Identity/deduplication | Verify stable identities within each consumer. |
| JH-007 | Manual edit protection | Preserve human decisions and approved content in every consumer. |
| JH-008 | Partial failure recovery | Feature-specific recovery; observed retrieval defect remains JH-040. |
| JH-009 | Data validation | Validate actual filtering and update boundaries. |
| JH-010 | Visibility | Lightweight summaries/errors per workflow; existing preparation UI JH-053/JH-059. |
| JH-014 | Incremental processing | D1 outstanding-work selection within each workflow; avoid redundant inference. |
| JH-015 | AI quality | Grounding and practical checks under JH-034 through JH-036/JH-027. |
| JH-018 | Scheduled refresh | Native Worker scheduling JH-063; availability implementation JH-045. |
| JH-019 | Measurement | Informal quality/time/friction findings under JH-027. |
| JH-023 | Dedicated database | No longer parked: D1 schema/query/form storage implemented JH-048/JH-053 through JH-059; private backfill user-verified. Consumer migration and final authority cutover remain outstanding. |
| JH-024 | Custom frontend | No longer parked: Worker queue, details, drafts, application bookkeeping and History implemented JH-049 through JH-058. External Access user-confirmed; browser/rollout coverage is not thereby proven. Company UI/manual coverage remain JH-062/JH-064. |

JH-001/JH-044 remain completed legacy source milestones; Worker replacements are JH-045/JH-011. Material posting-change detection remains deferred unless stale research becomes a demonstrated problem.

## Parked

| ID | Improvement | Revisit when |
|---|---|---|
| JH-003 | One-click application bookkeeping | Implemented Worker Mark applied covers explicit recording; revisit additional shortcuts only if email reconciliation leaves friction. |
| JH-017 | Application material access | Locating materials remains recurring friction after manual-operation audit. |
| JH-020 | Feedback-informed discovery | Repeated unsuitable recommendations demonstrate a problem. |
| JH-021 | Targeted preparation/resume tailoring | Existing materials/preparation prove insufficient. |
| JH-022 | Durable asynchronous orchestration | Bounded execution demonstrably cannot satisfy requirements. |

Automated submissions and general-purpose agent frameworks remain out of scope.

## Done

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
