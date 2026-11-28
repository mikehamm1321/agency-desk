# @agency/db

Server-only data access for Agency Desk (AD-024). Never import it from client code: `test/client-import.test.ts`
fails if a `"use client"` file, anything it imports, or anything under `apps/web/public` reaches it.

- `asStaff(claims, fn)`: every staff request. One transaction that runs `set local role authenticated`, blanks the
  legacy `request.jwt.claim`, `request.jwt.claim.sub` and `request.jwt.claim.role` settings, and sets
  `request.jwt.claims` to the verified token's claims. It then reads back `current_user`, `auth.uid()`,
  `auth.jwt()->>'aal'` and `auth.role()`, and aborts on any mismatch. The RLS policies in `supabase/migrations`
  decide what the call sees.
- `asService({ job, officeId }, fn)`: named server jobs only. One transaction as `service_role` (which bypasses RLS).
  It writes `system.<job>` to the activity log in the same transaction.
- `verifyStaffToken(authorizationHeader)`: verifies a Supabase access token with `jose`.
- `listWork`, `getWork`, `createWork`, `patchWork`, `addChecklistItem`, `officeForDetails`: the desk API's data
  calls, all inside `asStaff`.

## Environment (server only; never `NEXT_PUBLIC_`)

| Variable | Required | What it is |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string. The login role must be able to `set role authenticated` and `set role service_role` (Supabase's `postgres` role can). Prepared statements are off, so the transaction pooler (port 6543) works. |
| `DATABASE_POOL_MAX` | no | Connections in the pool, default 5. Use 1 per serverless instance if the pooler is small. |
| `SUPABASE_URL` | in production | `https://<project>.supabase.co`. The token's issuer must be `<SUPABASE_URL>/auth/v1`. With `NODE_ENV=production` and no `SUPABASE_URL`, every token is refused as not configured (500 `server_error`). |
| `SUPABASE_JWKS_URL` | one of these two | `https://<project>.supabase.co/auth/v1/.well-known/jwks.json`, for asymmetric signing keys (ES256, RS256). |
| `SUPABASE_JWT_SECRET` | one of these two | The project's legacy HS256 secret (at least 32 characters). If both are set, each token is checked with the key its algorithm needs. |

Tokens are refused (401 `session_required`) for: `alg: none`, a bad signature, an expired token or one with no
`exp`, `aud` other than `authenticated`, a wrong issuer, a missing or non-uuid `sub`, a role other than
`authenticated`, an anonymous sign-in, or a missing `aal`. aal1 tokens verify, and the routes answer 403
`two_step_required`.

## Tests

`pnpm exec vitest run packages/db`. The database tests run against the local PostgreSQL 16 from
`node scripts/pg-test.mjs start`, on a fresh database per run (`test/pg.ts`), and skip when it is not running.
