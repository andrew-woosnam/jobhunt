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

- **Google Sheets:** Legacy operational store; scheduled workflows still depend on it during the transition. Listings is the unapplied queue with editable Fit, derived Automated Preparation and derived application Priority; Applications tracks ongoing submitted applications; Job History retains terminal listings. Companies holds employer decisions; Application Forms records retrieval outcomes; Application Questions stores actual fields and drafts. Legacy Answers and DEMO are hidden; Answers remains historical drafting context.
- **Cloudflare Workers and D1:** Replacement application UI, API and relational data store under active development in `jobhunt-web/`. The committed baseline includes a read-only queue and listing details. Later interactive work and a remote import were reported during development, but their exact deployed revision and data parity have not been independently verified. D1 is the target source of truth, not yet the sole operational authority.
- **Google Drive and Gmail:** Candidate materials and employer correspondence.
- **Scheduled ChatGPT workflows:** Discovery, evaluation, answer drafting and correspondence reconciliation.
- **Google Apps Script:** Deterministic application form retrieval for Ashby and Greenhouse, with incremental processing, persistent retrieval status and execution logging. Shared Ashby and Greenhouse board retrieval and availability reconciliation are implemented in source; live deployment and scheduled verification are pending.
- **GitHub:** Authoritative source for code, project documentation and the application drafting prompt (runtime retrieval pilot).

## Target architecture and cutover

Cloudflare D1 will hold operational employer, listing, application, form and question state. A TypeScript Worker serves the private application UI and a narrowly scoped authenticated API for automation; scheduled Worker handlers execute deterministic retrieval, normalization, availability checks and bookkeeping. Scheduled ChatGPT tasks continue to provide research, fit assessment, drafting and Gmail-based confirmation reconciliation. Gmail and Drive remain the private sources for correspondence and candidate materials; GitHub remains authoritative for code and versioned instructions. Do not add a paid LLM API, general workflow engine or permanent bidirectional Sheets synchronization merely to complete this migration.

The immediate goal is a safe source-of-truth cutover, not new features. Establish the committed/deployed baseline, reconcile the historical import and prove authenticated scheduled ChatGPT-to-Worker access with a small read/write workflow before expanding the API. Port the existing deterministic ATS adapters and retrieval semantics, preserving manual decisions and handling transient failures. Keep legacy consumers operational until their replacements are ready; coordinate writer shutdown, final reconciliation and activation of D1-backed consumers so that there is only one authoritative writer path for each record. Archive Sheets read-only after verification. See the [cutover backlog](BACKLOG.md#now) for acceptance criteria and sequencing.

## Intended workflow

The goal is a continuously maintained queue of current, prioritized, application-ready opportunities. The following is the target workflow, not a description of functionality already implemented.

| Operation | Executor | Target cadence |
|---|---|---|
| Discover and research new employers | AI | Two or three times per week, plus ad hoc |
| Approve or exclude employers | Human | As needed |
| Retrieve postings from approved employers, normalize and deduplicate them, and filter obvious mismatches | Cloudflare Worker | Daily |
| Evaluate new listings for technical fit, eligibility, compensation tradeoffs and priority | AI | Daily |
| Retrieve actual application questions for suitable, previously unprocessed listings | Cloudflare Worker | Daily |
| Draft substantive answers using candidate evidence and employer context | AI | Daily |
| Review, reprioritize, dismiss or submit applications | Human | As needed |
| Reconcile unambiguous application confirmations | ChatGPT + Gmail, validated Worker API writes | Daily |
| Verify continued availability of unapplied listings | Cloudflare Worker | Daily, preferably during board retrieval |

```mermaid
flowchart TD
    A["AI: Discover employers"] --> B["Human: Approve employers"]
    B --> C["Worker: Retrieve, deduplicate and filter listings"]
    C --> D["AI: Evaluate fit and priority"]
    D --> E["Worker: Retrieve application questions"]
    E --> F["AI: Draft substantive answers"]
    F --> G["Human: Review and apply"]
    G --> H["ChatGPT + Gmail: Reconcile confirmations via API"]
    C --> I["Worker: Verify posting availability"]
    I --> J["Update opportunity queue"]
    H --> J
```

**Eligibility and filtering.** Employer approval is a human decision. Use deterministic filtering for clear mismatches and reliable structured constraints; leave ambiguous cases for AI evaluation. Suitable listings at approved employers proceed to application preparation without mandatory individual approval. The user retains control over whether to apply, dismiss or reprioritize a listing.

**State and coordination.** D1 is the target shared persistent state. During migration, the following Sheets semantics are compatibility requirements, not a mandate to reproduce its tab layout in D1. Each operation processes outstanding work, preserves existing decisions and avoids duplicate processing. Employer eligibility, listing suitability, availability, preparation progress and application lifecycle are distinct concepts; introduce separate fields only when implementation requires them. Confirmed posting closures should leave application history intact. A failed form request, network error or ambiguous redirect is not proof of closure. Present a prioritized, actionable queue rather than requiring the user to manage internal workflow states. Review is retired. Listings membership implies pre-application intent; application status belongs in Applications and Job History. Listings has no Status field; its Automated Preparation is derived from retrieval and drafting progress: Complete, Partial or Pending. This describes automation coverage, not permission or readiness to apply. Fit (Strong, Good, Stretch) is the AI assessment, manually overridable. Priority uses Fit base values Strong=1, Good=3, Stretch=4, plus one unless preparation is Complete; lower is earlier, and unrated listings have blank Priority. Strong Fit always outranks Good or Stretch regardless of preparation. Automated retrieval and drafting order by Fit, not Priority. Existing fit assessments are not automatically overwritten. Do not infer explicit employer approval from legacy decisions.

**Execution boundaries.** Prefer scheduled Worker handlers for retrieval, filtering, validation and bookkeeping; retain scheduled ChatGPT tasks for open-ended research, nuanced judgment, writing and existing Gmail access. Worker APIs must validate identity, eligibility, allowed transitions and non-overwrite rules; agent instructions alone are not authorization. Defer unsupported or ambiguous cases to AI-assisted or manual review as appropriate. Cadences are approximate, not strict dependencies: a downstream operation can pick up newly available records on its next run. No paid LLM API or additional orchestration infrastructure is required for this design.

## Development and deployment

### Cloudflare application (JH-047–JH-050 committed baseline)

`jobhunt-web/` contains a TypeScript Cloudflare Worker with Wrangler, generated runtime types and Vitest tooling. The migration is now the active architectural direction. The description below reflects the committed baseline, not all reported local or deployed work. Source development does not authorize deployment, live migrations or changes to active tasks.

The initial D1 migration defines companies, listings, applications and application questions. `/api/listings` returns listing IDs, company names, titles, apply URLs and effective fit (manual override before assessed fit), excluding closed, dismissed and applied listings. Wrangler serves `public/index.html` at `/`: a read-only job queue with role links, company and fit, plus loading, empty and retry states. Paths without a matching asset or API route return 404. Local synthetic tests apply the migration and verify queue filtering, fit precedence and ordering. Authentication and automation integration are not present in the committed baseline. A complete one-time migration and final reconciliation are required; permanent Sheets synchronization is not planned.

From `jobhunt-web/`, run `npm ci`, `npm run cf-typegen`, `npx tsc --noEmit` and `npm test -- --run`. `npm run dev` starts development; the current `DB` binding has `remote: true`, so development can access the configured remote D1 database. Use an isolated database or disable remote bindings before experiments with private data. Tests explicitly disable remote bindings. Deployment and remote migrations require separate authorization.

Queue roles link to `/listings/:id`, which displays company, effective fit, notes and a validated HTTP(S) application link. Details remain accessible for existing listings outside the open queue. The queue sorts by effective fit (Strong, Good, Stretch, then unassessed), followed by company and title without case sensitivity, then ID. Detail responses escape stored text and disable caching; unknown listing IDs return 404.

### Legacy Apps Script (retain until replacement is verified)

Apps Script source and its manifest live in [`apps-script/`](apps-script/). Google hosts and executes the script; the repository is the source of truth. Use Google's [clasp CLI](https://developers.google.com/apps-script/guides/clasp) to synchronize local source with an existing Apps Script project.

One-time setup: install `@google/clasp`, enable the Apps Script API, authenticate with `clasp login`, and configure a local `.clasp.json` for the target project. Keep project-specific configuration and credentials out of Git.

After reviewing and committing changes, deploy from the repository root:

```sh
git pull --ff-only && (cd apps-script && clasp push)
```

For availability, run `node tests/availability.test.js` locally, deploy using the command above, then run `previewJobAvailability` (or the Job Hunt menu preview) and inspect execution logs. Preview makes no tracker writes. Verify proposed closures against live postings before manually running `checkJobAvailability` and installing a daily time-driven trigger for that function. It updates Last Checked only for verified open listings; confirmed closures move to Job History with Status and Next Action set to Closed and Last Checked recording the first archived observation. Unsupported and uncertain results are logged and left unchanged. An interrupted append-before-delete transfer can resume if the archived row still matches, closure is reconfirmed and no application exists; conflicts require review. Avoid concurrent tracker edits during live reconciliation. Retain existing AI availability checks until the replacement availability workflow is verified and JH-046 is completed. Do not add new Apps Script deployment work solely to retire it immediately afterward.

Manage scheduled triggers, authorization and execution history in Apps Script. Avoid editing source in the hosted editor because subsequent pushes replace the remote source. Automated deployment is deferred.

### Scheduled ChatGPT workflows

AI workflow instructions are being piloted as version-controlled Markdown in [`prompts/`](prompts/). The existing application drafting task is configured to fetch [`draft-answers.md`](prompts/draft-answers.md) from the default branch on each run and report the file revision. It must stop without writes if retrieval fails. Task scheduling, connections, private tracker configuration and candidate evidence remain outside the public repository. Changes to this prompt require no Apps Script deployment. Keep its Sheets instructions and current authorization intact until the D1-backed drafting workflow is tested and deliberately switched over.

## Project status

Application form retrieval (JH-004), AI drafting integration (JH-026), derived preparation visibility (JH-041) and retirement of legacy listing-specific motivation storage (JH-032) are implemented. Unattended execution, failure recovery and practical application quality still need verification.

Next, prioritize the Cloudflare cutover in the backlog. The existing Sheets and Apps Script workflows remain operational dependencies until their replacements are validated. Employer approval (JH-012), approved-employer board discovery (JH-011), suitability evaluation and availability reconciliation remain relevant outcomes, but new deterministic implementation should target the Worker. Continue validating preparation during normal use; do not delay useful applications for architectural polish.

See the [engineering journal](JOURNAL.md) for design decisions and results, and the [backlog](BACKLOG.md) for current priorities.
