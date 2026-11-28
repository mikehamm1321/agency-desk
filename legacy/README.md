# Legacy demos (never edit)

The three demos this product grows from, exactly as they were deployed on 2026-11-28. They are reference material and
the source of the golden tests (AD-010): the new code must give the same answers. **Never edit a file here.** To work
on the desk, read the split parts in `desk/split/`, not the 345 KB `desk/index.html`.

| Path | What | Source | sha256 (first 16) |
|---|---|---|---|
| `desk/index.html` | Office Desk: home brief + Renewals, Service, Bills as `srcdoc` iframes, all state in `localStorage` | Served at https://agency-office-desk.vercel.app/ (Vercel project `agency-office-desk`, deployment `dpl_6fAxrFiZTwzzYC89A39hSFC2R2Qw`); not in any git repo before this | 610f86f5f5d439a7 |
| `desk/split/` | The desk split by `scripts/split-desk.mjs`: `shell.html` (home brief, frame loader, `syncDemoRequests` sample intake), `renewals.html`, `service.html`, `bills.html`, `manifest.json` | Generated; `node scripts/split-desk.mjs --verify` proves the parts rebuild `desk/index.html` byte for byte | - |
| `quote/index.html` | Quote calculator: 8 lines, sample 2026 rate tables, 3 sample carriers, EN/ES, "Send request" sends nothing | `outreach` repo `insurance-outreach/quote-demo/index.html` (= https://agency-quote-demo.vercel.app/) | bb07218949014735 |
| `tax/index.html` | Tax document reader: front desk and client phone views, W-2 / 1099-NEC / 1099-INT samples, preparer check, mock tax-software screen, EN/ES | `outreach` repo `taxdocs-outreach/demo/index.html` (= https://tax-docs-demo.vercel.app/) | e62f40cab0380b2f |
| `worker/index.html`, `office.html`, `portal.html` | Older "Universal Agency" site concept, older Office Desk, and client quote portal | Static assets served by the Cloudflare Worker `universal-agency-demo` (https://universal-agency-demo.michaelhammill13.workers.dev/) | 22a1fad4…, 51d41b6c…, cc5cd9d7… |
| `worker/worker.mjs` | That worker's API: quote intake validation, idempotent ids, caps, 7-day retention, same-origin check | Transcribed from the deployed bundle's source map; reference only, not byte-exact, never run | - |

All people, businesses, carriers and numbers in these files are made up.
