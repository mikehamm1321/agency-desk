# Security tests (AD-044)

Tests that guard the whole app rather than one feature. They read the code and run the built app; they change no
production code.

| File | Runs with | Guards |
| --- | --- | --- |
| `inventory.ts` | (shared) | The route lists: every page and route handler under `apps/web/src/app`, each marked `public`, `demo` (the tax desk) or `staff`, with a sample URL. Used by the tests below and the e2e specs. |
| `routes.test.ts` | vitest | Every route is on a list, no list entry is stale, nothing in `app/` is of an unknown kind (parallel or intercepting routes, stray files), each entry sits inside its class's paths, every staff handler returns `deskRoute(request, ...)` from `@/lib/server/desk-api`, and every tax desk handler starts with the tax desk's `deskRoute` or the `sampleAllowed()` gate (pages: `await connection()` then `if (!sampleAllowed()) return`). The failure cases are proved on a copy of the app tree in a temp dir. |
| `no-leaks.test.ts` | vitest | Every committed sample (PDF and photos) through the reader on its recorded replies, then `buildSheet`, `sheetCsv`, `sheetPdf` (pdftotext and raw bytes), `fillPayload` without `includeTins` and the tax desk's `sheetFile`, with console, stdout, stderr and the reader's own log (`EXTRACT_LOG=1`) captured. No full SSN or EIN from the expected files, or from what the reader returned, may appear anywhere. A control shows the same hunt does find them when `reveal` / `includeTins` is asked for. |
| `../e2e/security/headers.spec.ts` | Playwright, built app | On a configured production server and the demo server: `nosniff` and no `X-Powered-By` everywhere; `frame-ancestors 'self' https:` on `/q/**` only and `'self'` elsewhere; `Referrer-Policy: no-referrer` on `/u/**`; `Cache-Control: no-store` on JSON; bad input on every API route method is refused with JSON `{ error }` (plus `fields` on the new-client form), no stack trace, nothing echoed, nothing logged. |
| `../e2e/security/auth.spec.ts` | Playwright, built app | Every staff route and method answers 401 `session_required` with no token, a malformed, forged (wrong secret), unsigned, wrong-issuer, expired or service-role token; a server with no token secret fails closed (500); every tax desk route answers 503 `not_configured` and sets no cookie without `AGENCY_DEMO`, and its pages show the not-set-up notice with no sample names. |

The e2e specs start their own `next start` servers (`../e2e/security/servers.ts`) and run in the desktop project only.
They need the production build: `WAIT_LOCK=15 node scripts/check.mjs --full` makes it and runs them.

## Adding a route

1. Add the page or route handler under `apps/web/src/app` as usual. `routes.test.ts` now fails with
   `every route is on a list`.
2. Add one entry to `ROUTES` in `inventory.ts`: its path in Next's segment form with route groups removed
   (`/api/desk/work/[id]`), its kind (`page`, `route` or `metadata`), its access and a concrete `sample` URL.
   - `public`: only under `/`, `/q/**`, `/u/**`, `/api/quote/estimate`, `/api/upload/new-client`, `/api/intake/**`.
   - `demo`: the tax desk, `/desk/tax/**`, gated by `sampleAllowed()` until real staff sign-in replaces it.
   - `staff`: `/api/desk/**`, through `deskRoute`. A staff page (`/desk/**` outside the tax desk) has no guard check
     yet and fails on purpose: the lead decides its guard and adds the check to `guardProblem`.
   A path outside its class (a staff route under `/u`, say) fails `each list entry sits inside the paths of its class`.
3. Update the counts in `routes.test.ts` (`counts match the inventory`). The e2e specs pick the new entry up by
   themselves: its exported methods are probed with bad input, and staff or tax desk routes get the access checks.
4. When the tax desk moves to real staff sign-in, move its entries from `demo` to `staff` and change the guard check
   in `guardProblem` to the new session guard; the 503 checks in `auth.spec.ts` then become 401 checks.
