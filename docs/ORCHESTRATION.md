# How the agency system gets built: lead, workers, scripts and checks

Plan written Nov 28, 2026, for the product in `docs/PLAN.md`; revised the same day for the facilitator principle (we are
not the database: a work list pointing into QQCatalyst, BTIS, CrossLink and the mailbox). Status: **wave 0 done.** It follows the
agent-team method (lead plus short-lived workers, scripts for anything repeatable, checks before agents), set for
**quality first**: the strongest model writes and reviews anything touching money, tax data, access rules or the reader;
cheaper models only read, research or review copy. Tokens are saved by not wasting them (scripts, small briefs, compact
output, recorded API replies), never by using a weaker model for work that matters.

## 1. Bottlenecks (mapped before designing the team)
| Kind | What | Rule |
|---|---|---|
| Exclusive resources | The Supabase projects (migrations, storage policies, secrets); Vercel deploys; real Claude API spend; this container's CPU for `next build` and Playwright | The lead alone touches Supabase and deploys. Builds and browser tests take a lock (`scripts/lock`), one at a time |
| Non-mergeable files | `pnpm-lock.yaml`, generated Supabase types, migration numbering, `packages/core/src/contracts/**` (shared schemas) | Lead only. Dependencies the plan already knows are installed in Wave 0; a worker who needs another stops and asks |
| Checks that exist | None yet: the demos have no tests | Build the checkers first (Wave 0 and 1), then add workers |
| Human gates (Michael) | Keys and accounts, spending, deploys, anything at the office or with real client data, the TaxPass decision (Q2), taste on screens | Batched: two short reviews a week (contact sheet of screens EN/ES, phone and desktop, plus a decision list with recommendations) |
| Answers from the office | Q1 to Q4 (CrossLink version, TaxPass use, Spanish, folder import) | The real serial bottleneck. Ask now; every phase has a default so nothing waits idle |
| Cost of a full run | Expected: unit tests under a minute, `next build` 2 to 4 minutes, Playwright 3 to 6 minutes | Measured in Wave 0 (AD-004); nightly full runs happen in GitHub Actions with no AI |

## 2. The team
| Role | Who | Model | Does | Never |
|---|---|---|---|---|
| Director | Michael | - | Decisions, keys, spending, approvals, taste | - |
| Lead | This session | Opus 5.5 | Writes task cards and shared contracts, owns Supabase, secrets, lockfile and deploys, reviews every worker output, merges serially, keeps `docs/PROGRESS.md` | Skips a check, merges unreviewed work |
| Code worker | Short-lived agent, own git worktree | Opus 5.5 | One card, only its owned paths, leaves changes uncommitted on `task/AD-xxx` | Merges, touches another card's files, Supabase, secrets |
| Verifier writer | Short-lived agent | Opus 5.5 | Tests and checkers: golden tests, form fixtures, RLS matrix, end-to-end, security tests | Changes the code under test |
| Reviewer | Fresh agent, no stake in the code | Opus 5.5 for money, tax data, access rules, the reader, uploads; Sonnet 5.5 for UI and copy | Reads the diff against the card and the plan, reports findings | Edits |
| Researcher | Short-lived, read-only | Sonnet 5.5 | Sourced briefs (CrossLink facts, CrossLink input-screen order) | Edits outside `docs/research/` |

Limits: at most **3 code or verifier workers at once** (the lead's review time is the cap), plus one read-only
researcher or reviewer. No standing team: a worker ends when its card is done. Delegate only work that is about 30
minutes or more, independent, file-only and checkable; the lead does the rest.

## 3. Repo layout and who owns what
Repo: `mikehamm1321/agency-desk`. Working branch: `claude/unified-insurance-system-ginyv9` (session rule); worker
branches `task/AD-xxx` in worktrees; pull request to `main` only when Michael asks.
```
agency-desk/
  CLAUDE.md                lean: what this is, the rules, where things are (every agent loads it)
  docs/WORKER_BRIEF.md     one page workers read instead of the plans
  docs/PLAN.md, docs/ORCHESTRATION.md   these two files, moved
  docs/PROGRESS.md         current state only; history to docs/progress/ARCHIVE-*.md
  docs/tasks/AD-xxx.md     task cards (template: docs/tasks/TEMPLATE.md)
  docs/research/           researcher briefs
  legacy/                  the demos exactly as deployed (desk, quote, tax, worker), never edited
  legacy/desk/split/       desk split into shell, renewals, service, bills by script
  apps/web/                Next.js 16: (public)/q, (public)/u, (desk)/desk, api/
  apps/web/public/desk/    the legacy desk pages, adapted to the store client (Phase 1)
  packages/core/           pure TypeScript, no I/O: money, dates, commission math, rating engine, i18n, contracts
  packages/core/src/contracts/   Zod schemas shared by API, UI and reader (lead only)
  packages/extract/        the form reader: per-form schemas and prompts, two reads, code checks, record/replay
  packages/crosslink/      hand-off: file names, data sheet (PDF, CSV), fill payload for the extension and helper
  packages/connectors/     one module per system (mailbox, QQCatalyst, transit store): read live, write back, scan; no copies
  tools/crosslink-extension/  Chrome extension: fills CrossLink Online from checked numbers (only if Q1 is Online)
  tools/formgen/           made-up W-2/1099 generator for the evaluation set
  tools/crosslink-extension/  Chrome extension that fills CrossLink Online (rung 2a)
  tools/crosslink-filler/  Windows fill helper for CrossLink Desktop (rung 2b, only if needed)
  supabase/migrations/, supabase/tests/   schema, RLS policies, RLS test matrix
  tests/golden/, tests/fixtures/, tests/e2e/, tests/security/
  scripts/                 check, verify, lock, merge-card, new-card, review-pack, eval-extract, golden-*, contact-sheet
```

## 4. Scripts first (where the tokens are saved)
Built by the lead in Wave 0, before any worker starts. Every wrapper prints at most 20 lines: PASS or FAIL, counts,
only errors as `file:line` with one line of context, and the path to the full log in `.logs/`.
| Script | Does | Saves |
|---|---|---|
| `scripts/check` | Type check, lint, unit tests, RLS tests; `--full` adds `next build` and Playwright (takes the lock) | Reading long tool output |
| `scripts/verify AD-xxx` | Runs only the done-criteria commands listed in that card | Re-deriving what "done" means |
| `scripts/lock take/release/status` | One build-and-test lock with owner, card and start time; stale after 20 minutes | Parallel builds slowing each other |
| `scripts/merge-card AD-xxx` | Rebase, take lock, full check, merge or refuse with the summary | A manual multi-step routine |
| `scripts/review-pack AD-xxx` | Diffstat, files outside the card's owned paths (refuses if any), check summary, the card's done list as a checklist | The lead reading whole files to review |
| `scripts/new-card AD-xxx` | Card from the template with the next free id | Boilerplate |
| `scripts/split-desk.mjs` | Splits the 345 KB desk file into its parts and proves the split is lossless (reassembles byte for byte) | An agent reading 345 KB |
| `scripts/golden-quote.mjs`, `golden-desk.mjs` | Run the legacy JavaScript in a Node sandbox over an input grid and write expected outputs | Hand-written expectations |
| `scripts/eval-extract.mjs` | Runs the reader over the made-up forms, scores every field, reports silent errors, cost per document; `--max-usd` caps spend; `--replay` uses recorded replies (free) | Eyeballing reader output |
| `scripts/contact-sheet.mjs` | Screenshots of key screens, EN and ES, phone and desktop, into one image for Michael | Viewing many images |
| Nightly GitHub Action | `scripts/check --full` and the reader in replay mode, writes `NIGHTLY.md`; no AI | Paying an agent to run tests |

Other token rules: workers read `WORKER_BRIEF.md`, their card and the contract files only, never the plans or the 345 KB
legacy file; tests never call the Claude API (record and replay; live evaluation runs only on demand within an approved
budget); long runs go to the background with a notification, never polled; any routine run three times becomes a script.

## 5. Checks that let agents work unattended
| Check | Built in | Judges |
|---|---|---|
| Lossless split | AD-002 | The legacy desk still works exactly as deployed after splitting |
| Golden tests | AD-010 | Ported rating engine and desk helpers give the same answers as today's demos |
| Contract tests | AD-005 | API, UI and reader agree on every shape (Zod) |
| RLS matrix | AD-014 | Two offices, every table, every role: nobody sees another office's rows; front desk cannot read transit payloads |
| Nothing outlives its expiry | AD-014, AD-041 | Transit records and bucket objects are gone after hand-off and after their expiry; no table holds a copy of a QQCatalyst or BTIS record, an email body, a tax amount or a full tax ID (a schema test fails on columns that could) |
| Reader evaluation | AD-012 + AD-021 | Per-field accuracy on made-up forms; the release bar is **zero silent errors** (every wrong value in the final output was flagged for the preparer), plus at least 99.5% fields exact on clean forms and 98% on phone-photo variants |
| End-to-end | AD-032, AD-044 | Quote flow EN/ES, double submit, foreign origin, rate limits; upload with expired or revoked links, wrong file types, size caps, masked numbers on screen, link expiry |
| No tax data in logs | AD-044 | A test sends a made-up form through the whole path and fails if any SSN, EIN or amount pattern reaches logs, emails or error reports |
| Security review | AD-050 | Independent scan and fresh-eyes review before any real document |

## 6. Waves and task cards
Card sizes and token budgets: S up to 100k, M up to 250k, L up to 500k. A worker that reaches its budget, or fails the
same problem three times, stops and reports with its Progress section filled in, so it can be resumed, not restarted.
Dates assume the keys in section 8 arrive on time.

### Wave 0, lead only (Nov 30 - Dec 2)
| Card | What | Done when |
|---|---|---|
| AD-001 | Scaffold: pnpm workspace, Next.js 16 app, packages, TypeScript, ESLint, Vitest, Playwright; install every dependency the plan names (`@anthropic-ai/sdk`, `zod`, `@supabase/supabase-js`, `pdf-lib`, `sharp`, Turnstile, Resend); lean `CLAUDE.md`, `WORKER_BRIEF.md`, `PROGRESS.md`, card template | `scripts/check` passes on an empty app |
| AD-002 | Bring the demos into `legacy/` unchanged (desk from the Vercel deployment, quote, tax, worker source) and split the desk by script | Reassembled desk equals the deployed file byte for byte |
| AD-003 | The scripts in section 4 (except the eval and golden scripts, which their cards write) | Each prints a compact summary; lock refuses a second taker |
| AD-004 | Feasibility, evidence only: can this container run Postgres for RLS tests, Playwright, a worktree build; how long each takes | Numbers written in `PROGRESS.md`; any blocker has a fallback |
| AD-005 | Shared contracts: quote request, per-form tax document schemas (by box), desk records, API shapes | Contract tests pass; every later card builds against these |

### Wave 1, checks and research (Dec 2 - Dec 5): 3 workers + 3 researchers
| Card | Agent | Owns | Depends | Done when | Size |
|---|---|---|---|---|---|
| AD-010 Golden tests, quote engine and desk helpers | Verifier, Opus | `scripts/golden-*.mjs`, `tests/golden/**`, `packages/core/test/*.golden.test.ts` | AD-002 | Expected outputs for at least 500 calculator inputs across all 8 lines and both languages, and for every shared desk helper | M |
| AD-012 Made-up form fixtures | Verifier, Opus | `tools/formgen/**`, `tests/fixtures/forms/**` | AD-005 | 250+ forms covering the whole launch set (W-2 including two-up copies, 1099-NEC, -INT, -DIV, -MISC, -R, -G, -K, SSA-1099, 1098, 1098-T, 1098-E, 1095-A, sample IDs, and multi-page PDFs mixing forms), each as clean PDF and phone-photo variants (tilt, shadow, blur, crop), expected values valid against the contracts, same seed gives the same files, no real person or employer | L |
| AD-014 Schema and RLS | Code worker, Opus | `supabase/migrations/**` (draft), `supabase/tests/**` | AD-005 | The facilitator schema (work list, refs, checklist, transit with expiry, connections, activity), RLS forced on all, purge function, the matrix and the no-copies schema test pass on local Postgres; the lead applies it | M |
| AD-015 Connector facts | Researcher, Sonnet | `docs/research/connectors.md` | - | Sourced answers: QQCatalyst API (access route, auth, endpoints for customers, policies, notes, tasks, prospects, attachments, rate limits); BTIS (any API or partner feed, email types, portal terms on automated form filling); Gmail and Microsoft Graph read access for a single business (scopes, Google Workspace internal app vs public review, Microsoft admin consent) | S |
| AD-016 Quoting APIs | Researcher, Sonnet | `docs/research/quoting-apis.md` | - | Sourced comparison of quoting platforms and carriers with APIs (CoverForce, Tarmika, Semsee, Zywave/TurboRater, EZLynx, PL Rating, Coterie, Pie, and others found): access terms, cost, lines, California and contractor appetite, appointment requirements, test environments, what can be read without storing; a recommendation |
| AD-013 CrossLink facts and screen order | Researcher, Sonnet | `docs/research/crosslink.md` | - | Sourced answers: any CrossLink API, partner program or import format; Zapier events and fields; TaxPass languages; and, from CrossLink's manuals and tutorials, the input-screen order of every launch-set form for the data sheet; plus the question list for CrossLink support | S |

### Wave 2, core pieces (Dec 5 - Dec 11)
| Card | Agent | Owns | Depends | Done when | Size |
|---|---|---|---|---|---|
| AD-020 Core port | Code worker, Opus | `packages/core/src/**` except contracts | AD-010 | All golden tests pass; money in integer cents; no I/O in the package | M |
| AD-021 Form reader | Code worker, Opus | `packages/extract/**`, `scripts/eval-extract.mjs` | AD-005, AD-012 | Opus 5.5, effort high, structured outputs from the Zod schemas, refusal fallback, two reads and comparison, code checks, record and replay; replay tests pass; one live evaluation within the budget Michael approves meets the bar in section 5 | L |
| AD-022 Desk data layer | Code worker, Opus | `apps/web/public/desk/**`, `apps/web/src/lib/desk-store/**` | AD-002, AD-005 | The three legacy desks read the work list and fetch item details live through a connector interface (mocked in tests) instead of saving cases in `localStorage`; nothing they show is persisted except work-list fields; Playwright smoke passes | M |
| AD-023 Auth, roles, desk shell, activity log, transit store | Lead | Supabase, `apps/web/src/app/(desk)/layout*`, `apps/web/src/lib/auth/**`, `packages/connectors/src/transit/**` | AD-014 | Staff sign in with two-step sign-in; roles hide desks; every action logged; transit records encrypted, deleted on hand-off, purged on expiry (scheduled) | - |

### Wave 3, quote calculator live (Dec 9 - Dec 18)
| Card | Agent | Owns | Depends | Done when | Size |
|---|---|---|---|---|---|
| AD-030 Public calculator and embed | Code worker, Opus | `apps/web/src/app/(public)/q/**`, `apps/web/src/components/quote/**`, `apps/web/public/embed/**` | AD-020 | Same screens as the demo, rates and carriers from office settings, ballpark labels everywhere, EN/ES, embed script works on a plain test page | M |
| AD-031 Intake API and Quote requests desk | Code worker, Opus | `apps/web/src/app/api/intake/**`, `apps/web/src/app/(desk)/desk/quotes/**`, `apps/web/src/lib/email/**` | AD-023 | Idempotent by request id, Turnstile, rate limits, origin allowlist; the request is delivered to the office mailbox (Resend, test mode) and becomes a work-list row; the transit copy is deleted on delivery; QQCatalyst prospect push behind a flag for AD-061 | M |
| AD-032 Quote end-to-end and abuse tests | Verifier, Opus | `tests/e2e/quote/**` | AD-030, AD-031 | All cases in section 5 pass in the browser | S |

### Wave 4, tax (Dec 14 - Jan 8)
| Card | Agent | Owns | Depends | Done when | Size |
|---|---|---|---|---|---|
| AD-040 Upload links and client page | Code worker, Opus | `apps/web/src/app/(public)/u/**`, `apps/web/src/app/api/upload/**`, `apps/web/src/components/upload/**` | AD-023 | Personal links (hashed, expiring, revocable), new-client form waits for office confirmation, phone-first EN/ES, season list shown, numbers never shown | M |
| AD-041 Transit bucket, encryption, reading queue | Lead | Supabase storage and policies, `apps/web/src/lib/tax/**` | AD-021, AD-023 | Private bucket with expiring objects, links that expire in minutes, values and tax IDs only in encrypted transit records, a durable queue runs the reader once per document and retries safely | - |
| AD-042 Tax documents desk | Code worker, Opus | `apps/web/src/app/(desk)/desk/tax/**`, `apps/web/src/components/tax/**` | AD-040, AD-041 | Today list, document view (photo beside fields from the transit record, disagreements and failed checks marked), the check step, front desk scan, the paperwork checklist (form types and issuers only, next season built from it), reminders | L |
| AD-043 CrossLink hand-off, rung 1 | Code worker, Opus | `packages/crosslink/**`, `apps/web/src/app/api/handoff/**` | AD-013, AD-041 | Data sheet in CrossLink input order for every form, fill payload format for the extension and helper, files named for the Document Archive; marking a document handed off deletes its transit record and file and updates the checklist; only checked documents can be handed off | M |
| AD-044 Tax end-to-end and security tests | Verifier, Opus | `tests/e2e/tax/**`, `tests/security/**` | AD-040, AD-042 | All tax and no-tax-data-in-logs cases in section 5 pass | M |

### Wave 5, hardening and pilot (Jan 8 - Jan 22)
| Card | Agent | Done when |
|---|---|---|
| AD-050 Security review | Fresh reviewer, Opus (and the Claude Security scan) | Findings fixed by the lead or accepted by Michael in writing |
| AD-051 Spanish and accessibility review | Reviewer, Sonnet | Findings list; lead fixes |
| AD-052 Restore test and runbook | Lead | A backup restored into a scratch project and checked |
| AD-053 Office dry-run kit | Researcher drafts (Sonnet), lead edits | Made-up document pack and a one-page staff guide in English and Spanish |
| Pilot | Michael at the office | Dry run with made-up documents, then real clients (needs Q11) |
| AD-054 Chrome extension for CrossLink Online (rung 2a) | Code worker, Opus | Only if Q1 is Online and Q4 finds no import. Built against saved copies of each CrossLink Online form screen (captured at the office with made-up clients); fills only from checked numbers, only into a screen it recognizes, shows the preparer what it filled; tests fail the day a saved screen no longer matches |
| AD-055 Windows fill helper for CrossLink Desktop (rung 2b) | Lead designs, code worker builds, Opus | Only if Q1 is Desktop and Q4 finds no import; after the pilot. Field order recorded per form screen at the office; types only into a recognized screen, stops on anything unexpected; every fill reviewed by the preparer; dry runs with made-up clients before real ones |

### Wave 6, the insurance side on live data (Feb - Mar)
| Card | Agent | Done when |
|---|---|---|
| AD-060 Mailbox connector and sorting | Code worker, Opus | Reads the office mailbox with read-only scopes (Q4), sorts each new message (Opus 5.5, low effort), creates or moves work-list rows by reference; stores message IDs, never bodies; drafts sent only on a click from the office's own mailbox |
| AD-061 QQCatalyst connector | Code worker, Opus | Live reads of customers and policies by ID (never stored), notes and tasks written back where the API allows, quote requests pushed as prospects (Q5); a contract test against recorded responses |
| AD-062 Renewals and loss runs desk on live reads | Code worker, Opus | Renewal offers and loss runs from the mailbox tracked to due dates; follow-up drafts EN/ES; QQCatalyst note on send |
| AD-063 Applications desk with BTIS and carrier email tracking | Code worker, Opus | Submissions tracked by reference from BTIS and carrier emails (quote ready, more information needed, bound, issued, renewal) with due dates; quotes side by side read live from the emails; no portal filling |
| AD-064 Service and Bills desks on live reads | Code worker, Opus | Certificates, notices and changes tracked by reference; agency-bill math checked against commission rules, paid or unpaid on the work list, the invoice left in the mailbox |
AD-060 and AD-061 run in parallel (disjoint files); AD-062 to AD-064 follow, at most three at once.

## 7. How work moves
1. Lead writes the card (objective, owned paths, inputs, output, done criteria, budget, Progress section, stop rule),
   checks it overlaps no active card, starts the worker in its own worktree with only the brief, the card and contracts.
2. Worker finishes or stops and reports: files changed, commands run with their summaries, what is untested.
3. `scripts/review-pack` refuses any file outside the owned paths. A reviewer (model per section 2) reads the diff
   against the card; findings go back to the same worker (resumed, not restarted) or the lead fixes small ones.
4. `scripts/merge-card`: rebase, lock, full check, merge or send back. One branch at a time; never two merges between
   test runs.
5. Lead updates `PROGRESS.md` (done with commit hashes, blockers, decisions waiting with a recommendation, next).
Anti-stall: a blocker gets 20 minutes, then it is logged and the lead moves to work that does not need it; 90 minutes
without a merge triggers a self-check.

## 8. Keys, accounts and secrets Michael provides
Never paste a key in chat. Each goes straight into the service's own dashboard (Vercel, Supabase), or into this cloud
environment through the secure form that appears when the lead asks for it (stored on the environment, injected by the
proxy, never visible in the sandbox).

| # | What | Why | Needed by | How |
|---|---|---|---|---|
| K1 | **This session's GitHub access to `agency-desk`** | The code home. Right now this session gets "no access" to the repo | Day 1 (blocks Wave 0) | Install the Claude GitHub App on `agency-desk` (claude.ai/connect-github), then start a new session with `agency-desk` selected, or tell the lead to try attaching it again |
| K2 | Supabase: a **production** project and a **dev** project (spending: Pro plan for production backups, about $25 a month; dev can be free) | Database, logins, private file storage | Dec 3 | Michael creates both. Production keys go only into Vercel. For the dev project, the lead asks for its secret key through the secure form, scoped to that project's host |
| K3 | Vercel project for `agency-desk` in the existing team, and a domain or subdomain for the desk (Q6) | Hosting | Dec 8 | Michael creates the project and sets env vars in Vercel; deploys only on his OK |
| K4 | **Anthropic API key in a new workspace just for this product**, with a monthly spend limit (suggested $50), and a zero data retention request for that workspace (Q11) | The form reader | Dec 8 (evaluation), Jan (real documents) | Key into Vercel for production; for the evaluation in this session, the lead asks through the secure form for `api.anthropic.com`. **Spending:** approve an evaluation budget (suggested $25) |
| K5 | Resend API key and a verified sending domain | System email only: upload links, reminders, quote requests to the office mailbox | Dec 12 | Key into Vercel; DNS at the domain host |
| K6 | Cloudflare Turnstile site key (public) and secret | Spam control on the calculator and new-client form | Dec 12 | Michael creates the widget in Cloudflare; secret into Vercel |
| K7 | Transit encryption key (32 random bytes) | Encrypts transit records (read values, tax IDs) and connection tokens | Dec 20 | Michael runs `openssl rand -base64 32` on his Mac and pastes the result into Vercel only; the lead never sees it |
| K8 | CrossLink: no API key exists. For the extension or helper: an hour at the office with a preparer to capture each form screen using a made-up client (no real data). Zapier only if ever verified | - | Early January | Michael arranges the office visit |
| K9 | **Office mailbox access** (Q4): Google Workspace admin creates an internal OAuth app in their own Workspace, or Microsoft 365 admin consents to our app; read-only mail scope | The email scan | Feb (wave 6) | The office's admin, with Michael; tokens are stored encrypted, never seen by the lead |
| K10 | **QQCatalyst API access** (Q5): the agency's plan or Vertafore's partner program; credentials for a test agency first if Vertafore offers one | The QQCatalyst connector | Feb (wave 6); ask now, partner approval can take weeks | Michael asks Vertafore (800-444-4813) |

## 9. Measuring whether the team is worth it
Per card: accepted on first review or not, review rounds, tokens used, check failures caused by the merge, lead review
time. After Wave 1: many rejections mean the cards are too vague (fix the cards, not the worker count); if a worker's
output keeps needing rework, that kind of card goes back to the lead. Expect about 3 to 5 times one session's
throughput, not more; the office's answers and Michael's review time stay serial.

Rough total for Waves 0 to 5: about 25 cards, an estimated 4 to 6 million tokens across lead, workers and reviewers,
plus the reader evaluation spend in K4.

## 10. What Michael does now
1. Fix K1 (GitHub access to `agency-desk`) so Wave 0 can start Monday, Nov 30.
2. Ask the office Q1 to Q4 this week (CrossLink Desktop or Online, TaxPass use, Spanish), and call CrossLink support for Q4 (API, import format, Zapier actions).
3. Create the Supabase projects (K2) and approve the spending in K2 and K4.
4. Ask Vertafore about QQCatalyst API access now (K10): it gates the insurance side and approval can take weeks. Ask the office which email they use (Q4).
4. Say "go" for Wave 0. Nothing is built until then.
