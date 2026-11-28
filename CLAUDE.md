# Agency Desk

A workflow layer for an independent insurance and tax agency: it automates the work between their own systems
(QQCatalyst, BTIS, CrossLink, their mailbox) and tracks the paperwork, without being the database. Parts: the
**Office Desk** (staff), a public **quote calculator**, and **tax document upload** with our own form reader and a CrossLink hand-off. First customer: Universal Agency
Insurance & Tax Services, Watsonville. Nothing here handles real client data yet.

## Start every session here
1. `docs/PROGRESS.md`: where things stand, what is next.
2. Only the parts of `docs/PLAN.md` (what and why) and `docs/ORCHESTRATION.md` (how: waves, cards, scripts, keys) the task needs.
3. Workers: read `docs/WORKER_BRIEF.md` and your card in `docs/tasks/`, nothing else.

## Commands
- `node scripts/check.mjs` before every commit (split-desk, typecheck, lint, unit, RLS); `--full` adds build and Playwright under the lock.
- `node scripts/verify.mjs AD-xxx`, `review-pack.mjs`, `merge-card.mjs`, `new-card.mjs`, `lock.mjs`, `pg-test.mjs`: see ORCHESTRATION section 4.
- Every script prints 20 lines or fewer; full logs are in `.logs/`. Open a log only when the summary can't explain a failure.

## Stack
pnpm workspace. `apps/web` is Next.js 16.4 (App Router, React 19, Tailwind 4): read `node_modules/next/dist/docs/` before
using an unfamiliar Next API. `packages/core` (pure TS, contracts, money), `packages/extract` (form reader), `packages/crosslink`
(hand-off). Supabase (Postgres + RLS, Auth, private Storage) on Vercel. Tests: Vitest, Playwright (Chromium preinstalled;
`@playwright/test` pinned to 1.63.0), RLS tests on local PostgreSQL 16 (`scripts/pg-test.mjs`).

## Rules that are never bent
- **We are not the database.** QQCatalyst, BTIS, CrossLink and the office mailbox are the systems of record. We keep a work list of references, statuses and due dates; details are read live and never stored; documents and read values sit only in encrypted transit records that expire (7 days at most) and are deleted on hand-off. Social Security numbers are never written to a table.
- `legacy/` is never edited. Read `legacy/desk/split/`, never the 345 KB `legacy/desk/index.html`.
- `packages/core/src/contracts/**`, `pnpm-lock.yaml`, `supabase/migrations/**` on the real projects, secrets and deploys: lead only.
- Money is integer cents; tax ID numbers live only in transit, shown as last four; no tax document data in logs, emails or Zapier.
- The reader is Claude Opus 5.5 with structured outputs; tests use recorded replies, never the live API. Live evaluation only within a budget Michael approved.
- Clients never compute authoritative prices: the server recomputes every quote estimate.
- Never claim a certified, approved or partner integration with CrossLink or any tax software. CrossLink has no API; we fill its screens.
- No task is done without tests; never weaken a test to pass. Three failed tries at one problem: stop and report.
- Michael approves keys, spending, deploys, anything at the office or with real client data. Never paste or print a secret.
- User-facing copy: plain, short, English and Spanish; no em dashes.
