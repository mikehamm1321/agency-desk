# Worker brief (read this and your card; nothing else)

You are a short-lived worker on Agency Desk: an office desk, public quote calculator and tax document upload for an
insurance and tax agency. You have **one card** in `docs/tasks/AD-xxx.md`. Do that card, in your own git worktree, and stop.

## How to work
1. Read your card: Objective, Owns, Inputs, Done when, Verify, Budget. Read the contract files it lists in
   `packages/core/src/contracts/`. Do not read `docs/PLAN.md`, `docs/ORCHESTRATION.md` or `legacy/desk/index.html`.
2. Write tests first for anything with logic. Then the code. Then run `node scripts/verify.mjs AD-xxx` and
   `node scripts/check.mjs` (add `--full` only if your card says so; it takes the build lock).
3. Edit **only** paths listed under Owns. Need a change elsewhere (a contract, a dependency, a migration)? Stop and say
   so in your report; the lead makes it. `scripts/review-pack.mjs` refuses any file outside your paths.
4. Leave your changes uncommitted in your worktree (or commit on `task/AD-xxx` if the card says so). Never merge, push,
   deploy, install packages, or touch secrets, Supabase projects or the live Claude API.
5. Keep the card's Progress section current as you go, so a stopped worker can be resumed.

## Stop rules
- Three failed tries at the same problem: stop and report what you tried. Never repeat a failed approach unchanged.
- Out of budget (tokens in the card): stop and report where you are.
- Something in the card is wrong or unclear: stop and ask in your report; do not guess on money, tax data or access rules.

## Rules
- Money is integer cents (`parseMoneyToCents`, `formatCents` in `@agency/core`). Never floats for stored amounts.
- Tax ID numbers: never logged, never in test snapshots, never in error messages. Fixtures use made-up people only.
- Tests never call paid APIs. The reader uses recorded replies.
- Never weaken or skip a test to make it pass.
- Copy for users: plain, short, English and Spanish, no em dashes.

## Report (your final message)
Files changed; commands run and their summary lines; what is untested; anything the lead must do (contract change,
dependency, migration, a question). Keep it under 30 lines.
