# Progress

Current state only. History goes to `docs/progress/ARCHIVE-*.md`.

## Now (2026-11-28, end of day)
- **Everything that needs no keys is merged.** Waves 0-1; AD-017 (2026 forms); AD-020 core port; AD-021 reader (replay
  only); AD-022 desk data layer; AD-024 server data access (security reviewed); AD-030 calculator; AD-031 intake;
  AD-033 quote requests desk and one home over five desks; AD-034 desk polish (topic, tax counts); AD-040 upload page;
  AD-042 tax desk; AD-043 CrossLink sheet; AD-044 security tests; AD-051/052 Spanish and accessibility; AD-053 agency
  phone. Check: 621 unit tests, RLS suite (migrations 0001-0011), build, about 380 browser tests on desktop and phone.
- **Demo online (2026-11-30):** https://agency-desk-demo-henna.vercel.app (Vercel project `agency-desk-demo`, team
  par-snap, env `AGENCY_DEMO=1` only, no keys; sample office, nothing emailed or kept). Deployed from this branch with
  target production through the Vercel API; pushes to the branch make preview deployments, so redeploy the production
  demo the same way after changes.
- **Live demo read (2026-11-30):** `ANTHROPIC_API_KEY` is set in the Vercel project; the sample W-2 is read live by
  Claude (about 15 s, every box exact, two reads agree, six checks pass). The reader now sends a union-free "wire"
  schema (`packages/extract/src/wire.ts`: blank = "", checkbox = checked/unchecked/blank), because structured outputs
  allow at most 16 nullable or union parameters; code converts back and validates with `readSchemaFor`.
- **Supabase dev database (2026-12-01):** migrations 0001-0011 applied to the existing Supabase project
  `receptionist-demos` (ref `nmzkxlaonotpltsabtmh`, org TruckDay, Free plan, us-west-1), shared on Michael's choice
  because the Free plan allows two projects. Agency Desk's tables live beside the receptionist demo's (no name
  clashes; every grant and policy names only our tables). Checked: postgres is not a superuser and has BYPASSRLS;
  all 11 tables have RLS enabled and forced, none readable by anon. Security advisor: `storage_deletions` has no
  policy (intended, service_role only) and `transit_payload` / `delete_transit` are callable by signed-in users
  (intended, they check aal2 and role). **Test data only:** real client documents need their own production project
  (Pro, backups). The app does not use it yet: AD-023 (staff login) and AD-041 (Supabase stores) are next, and need
  the project's secret key and database URL in Vercel (Michael adds them; never pasted in chat).
- **Nothing running.** The stale `.claude/worktrees/AD-037` worktree (merged) can be removed.
- **Next, each blocked on Michael:**
  - Supabase projects (K2): AD-023 staff login with two-step sign-in; AD-041 real stores (transit bucket and records,
    upload store, tax desk store, intake on the database, office settings incl. phone and rates); apply migrations
    0001-0011 (check `rolbypassrls` for postgres first); flip the desk, upload and tax desk from memory stores.
  - Anthropic key and evaluation budget (K4): record real reader replies and run the live evaluation
    (`node scripts/eval-extract.mjs --live --max-usd N --samples`, then the full set).
  - Resend, Turnstile and `TRANSIT_KEY` (K5-K7): the intake in production. Vercel project and domain (K3).
  - Office answers: Q1 CrossLink Desktop or Online (AD-054 extension or AD-055 helper), Q4 email provider (AD-060
    mailbox scan; also sample BTIS emails with client details removed), Q6 carrier appointments (quoting APIs, AD-016),
    the K8 screen capture at the office.
  - QQCatalyst partner access (K10; OrangePartnerProgram@vertafore.com): AD-061 connector, then AD-062 to AD-064.
- **BTIS: email tracking only.** Working branch `claude/unified-insurance-system-ginyv9`. Nothing deployed. No keys in
  use. No real data anywhere.

## Wave 0 (lead)
| Card | Result |
|---|---|
| AD-001 Scaffold | pnpm workspace (`apps/web` Next.js 16.4.6 + React 19.3 + Tailwind 4; `packages/core`, `extract`, `crosslink`; `tools/formgen` deps for AD-012). Versions match citadel/profitplus. Lean `CLAUDE.md`, `docs/WORKER_BRIEF.md`, card template, GitHub Actions `check.yml` (push + nightly, no AI) |
| AD-002 Legacy | `legacy/` holds the desk (from the Vercel deployment, sha256 610f86f5…), quote and tax demos (identical to the live sites), and the old Cloudflare worker's pages and API (transcribed reference). `scripts/split-desk.mjs` splits the desk into `shell`, `renewals`, `service`, `bills`; the parts rebuild the original byte for byte (checked by `scripts/check.mjs`) |
| AD-003 Scripts | `check` (compact, `--full` under the lock), `verify`, `lock`, `review-pack` (refuses files outside a card's paths), `merge-card` (merge, full check, commit or abort), `new-card`, `pg-test`. Lock refusal tested; pg-test tested with a passing and a deliberately failing SQL test |
| AD-004 Feasibility | See numbers below. No blockers |
| AD-005 Contracts | `packages/core/src/contracts/`: common, quote (answers match the legacy calculator exactly), tax forms as data (14 forms, box lists from the IRS 2025 layouts; `readSchemaFor(type)` gives the reader's strict schema), tax views and upload, desk summary and records. `money.ts`: `parseMoneyToCents` refuses ambiguous text. 51 unit tests |

## Feasibility numbers (AD-004, this container: 4 CPUs, 15 GB)
| Step | Time |
|---|---|
| `pnpm install` (cold) | 8 s |
| typecheck / lint / unit | 4 s / 3 s / 1 s |
| `next build` | 4 to 5 s (placeholder app) |
| Playwright smoke, desktop + phone, against `next start` | 3 s |
| `scripts/check.mjs --full` total | 15 s |
| Local PostgreSQL 16 start (no Docker; `/var/lib/postgresql/agency-desk-test`, port 54329) | 2 s |
| IRS fillable PDFs (fw2, f1099*, f1098*, f1095a) | reachable from the container |
Worktrees: each installs in about 8 s and passes `scripts/check.mjs` (checked for AD-010, AD-012, AD-014). The build lock lives in the git common dir, so all worktrees share it; each worktree gets its own RLS test database.

## Decisions waiting (Michael)
- Office questions (`docs/PLAN.md`): Q1 CrossLink Desktop or Online, Q4 Google Workspace or Microsoft 365, Q5 QQCatalyst API access (ask Vertafore now; approval can take weeks), Q6 the agency's carrier appointments besides BTIS.
- K2/K4 spending approvals (Supabase Pro about $25/month; reader evaluation budget about $25) before wave 2.

## Notes for the lead
- Contracts note: tax form box lists follow the IRS 2025 forms; AD-021 must check them against the tax-year-2026 forms.
- Structured outputs may not accept every Zod constraint (array `max`, regex); AD-021 validates the parsed result
  with the same schema in code either way.
- Commits are authored as Claude (`noreply@anthropic.com`). If Vercel later blocks deploys from unknown authors (it
  does for ProfitPlus), set the author before the first deploy (K3).
- **For AD-020 (from AD-010):** legacy quirks are pinned in the golden files; the port must reproduce them or the lead
  decides to change them on purpose, with the golden updated in the same commit: `formatBps(-1)` gives "-1.-1%";
  `formatCents(5.5)` gives "$0.5.5"; `toCents("(-5)")` gives 500; `toCents(1.005)` gives 100 (float); `pctBps` rounds
  with `Math.round`, so $1,000 to $1,100.04 is 1000 bps and not re-shopped; `businessDaysBetween` loops forever on an
  invalid later date (left out of the grid; the port must refuse it). Recommendation: fix all of these in the port
  (cents are integers, invalid input throws) and record each change in the golden as a deliberate difference.
- **AD-014 merged (2026-11-28)** after an independent security review (13 findings, all fixed, each proven by a
  throwaway migration that undoes it). Before applying to the real Supabase projects (AD-023): run
  `select rolbypassrls from pg_roles where rolname = 'postgres'` and confirm the definer functions run as a
  non-superuser BYPASSRLS owner, as in the test shim; enable MFA (aal2) in Supabase Auth, since the database now refuses aal1.
  Choices kept: owner adds staff by user id (a wrong id only confirms a UUID the owner already holds); a reference of
  exactly nine bare digits is refused as a possible SSN.
- **For AD-041 (Supabase stores):** fill `PublicOffice.phone` (quote side) and the upload store's `ResolvedLink.officePhone`
  from office settings `phone` (migration 0010); quote rates from settings `rates` (production uses
  `DEFAULT_RATE_SETTINGS` until then); the tax desk's `TaxDeskStore` keeps the reader's original flags and each field's
  confirm/correct state in the transit payload (see `apps/web/src/lib/tax-desk/evaluate.ts`).
