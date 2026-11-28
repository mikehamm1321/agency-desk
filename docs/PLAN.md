# One system for the agency: Office Desk, quote calculator, tax document upload

Plan written Nov 28, 2026; revised the same day for CrossLink. Status: **plan only, nothing built yet.** How the build is
run (agents, task cards, scripts, checks, keys): `docs/ORCHESTRATION.md`.

First customer: Universal Agency Insurance & Tax Services, Watsonville (insurance, tax and DMV under one roof). Their tax
software is **CrossLink** (CrossLink Professional Tax Solutions). The product is built so it can be set up for other
agencies later. Code home: this repo, `agency-desk` (moved here from the outreach repo on Nov 28, 2026).

## What we are building
One product: one office login, one client list, one database, and two pieces the public uses on the agency's website.

| Piece | Who uses it | Where |
|---|---|---|
| **Quote calculator** | Website visitors (public, no login) | Embedded on the agency's website. Also inside the Office Desk so staff can run it during a phone call |
| **Tax document upload** | The agency's tax clients (personal link, no password) | Linked from the agency's website and sent by email. Also inside the Office Desk for scanning at the front desk |
| **Office Desk** | Agency staff (login with two-step sign-in) | Home brief, Renewals, Service, Bills, plus two new desks: **Quote requests** and **Tax documents** |

"Included in the Office Desk package" means the desk is the product; the calculator and the upload are parts of it with a
public side. Not separate apps.

## What CrossLink already does (checked Nov 28, 2026), and what that means for us
The pasted research said CrossLink has no public file-upload API and suggested a Zapier bridge or a desktop folder. That
part holds. But CrossLink also ships two things that overlap our tax piece, and the plan has to be built around them:

| CrossLink feature | What it does | Source |
|---|---|---|
| **TaxPassApp.com** (included) | CrossLink's own client site: clients register with the office's TaxPass ID or QR code, enter personal info, take photos of documents, track their return, sign remotely. The office can add its logo. On CrossLink Desktop the office clicks **TaxPass Retrieval** on the Work In Progress Summary; on CrossLink Online, **Import Mobile Returns**. "Any pictures and attachments submitted from TaxPassApp.com will be stored in the tax return Document Archive." | CrossLink TaxPassApp.com job aid (2023 edition, posted Jan 2025) |
| **Agent Intelligence** (included, no add-on; **we do not use it**, see the decision below) | Described as "advanced OCR". Reads uploaded PNG, JPG or PDF files and imports the data "directly into the appropriate fields of the tax return inside CrossLink" for **IDs, W-2, 1099-K, 1099-R and SSA-1099**. Does not cover every form; the preparer still reviews. Desktop vs Online support is not stated | crosslinktax.com/ai, CrossLink blog |
| **Zapier** | CrossLink lists a Zapier integration ("triggers" and "actions") but publishes **no list of events or fields**, and no zapier.com app page turned up. Whether any action can create a client or attach a document **is unverified**. The pasted research's "Zapier action creates/updates the client record" is an assumption, not a documented fact | crosslinktax.com/zapier, /integrations |
| **No public API** | No developer docs or partner program for pushing data or files in. Client list export to CSV exists. A third-party AI tool (SmartWiz) fills CrossLink Online through a Chrome extension and says "CrossLink Desktop is not supported" | Search, CrossLink manual and tutorials 2025, smartwiz.ai |

**Decision (Michael, Nov 28, 2026): our own reader reads every form.** We do not rely on Agent Intelligence, so quality
is ours to control and to measure: Claude reads each document twice, code checks the arithmetic, and a preparer checks
every number before it goes into CrossLink. CrossLink has **no public API** for putting data or files in (checked Nov 28:
the only integrations it lists are PayJunction for payments, bank products and an unspecified Zapier app). So the work
is in getting our checked numbers into CrossLink's screens, and that depends on Desktop or Online (Q1).

What the tax piece gives the office:
1. **Our reading on every form** the office collects: W-2, 1099-NEC, -INT, -DIV, -MISC, -R, -G, -K, 1099-B summaries,
   SSA-1099, 1098, 1098-T, 1098-E, 1095-A, IDs, and more as they ask. Measured on a test set before launch.
2. **One front door on the agency's own website** for insurance and tax, in English and Spanish.
3. **The season list:** who sent what, who is still missing a document from last year, reminders, and the preparer
   check before anything goes into CrossLink.
4. **One client record shared with insurance** (cross-sell).
5. **Getting the numbers into CrossLink** with as little typing as each CrossLink version allows (ladder below).
TaxPass can stay in use for what we do not replace (remote signatures, refund status); documents and numbers come
through us.

### How our checked numbers reach CrossLink
CrossLink has no API, so each route fills CrossLink's own screens. Start with rung 1, which always works, and add the
rung that fits their CrossLink version.
| Rung | How | Fits | Risk | When |
|---|---|---|---|---|
| **1. Data sheet and files (always works)** | Per client: every checked number for every form, laid out in CrossLink's input-screen order (PDF on screen beside the photo, plus CSV), and the documents as files named `Last_First_Form_Payer_2026.pdf` for the return's Document Archive. The preparer types from a clean, checked sheet instead of paper | Desktop and Online | None | First version |
| **2a. Browser extension (CrossLink Online)** | A Chrome extension for the preparer: open the client's return in CrossLink Online, click "Fill from Agency Desk", and it fills each form's fields from our checked numbers, then shows what it filled for the preparer to review. Another company (SmartWiz) already fills CrossLink Online this way, so it is proven to work | Online only | CrossLink changing its screens breaks the field mapping until we update it; tests against saved copies of each screen catch this the day it happens | If Q1 is Online |
| **2b. Windows fill helper (CrossLink Desktop)** | A small helper on the office PC: with a client's W-2 screen open in CrossLink Desktop, the preparer clicks "Fill" and the helper types the checked numbers into the fields in order, then the preparer reviews. Built only after recording each screen's field order at the office | Desktop only | The most fragile route: a CrossLink update or a moved field can type a number into the wrong box. It types only into a screen it recognizes, stops on anything unexpected, and the preparer always reviews | If Q1 is Desktop, after the pilot proves rung 1 |
| **3. A CrossLink import, if one exists** | Ask CrossLink support (800-345-4337) whether there is a partner program, a developer API or an import file format for W-2/1099 data. If yes, it replaces 2a and 2b | Either | None, if documented | Ask before building 2a or 2b |
| **4. Zapier** | Only if the office's own Zapier account shows a CrossLink action that creates or updates a client. Identity and status only; **never tax ID numbers, amounts or document links through Zapier** unless the office's security plan covers it and Michael approves | Either | Unverified | Only after verification |

Guardrail kept from outreach (`engine/lib/guard.js`): never call any of this a certified, approved or partner
integration with CrossLink. Add `CrossLink` to that rule's list of tax software names.

## What already exists (the foundation)
Everything below is a working demo with made-up data. Nothing has real accounts, storage or sending yet.

| Piece | Where the source is | What it does today | What it becomes |
|---|---|---|---|
| Office Desk | **Not in any git repo.** Only the deployed file on Vercel (project `agency-office-desk`, one 345 KB `index.html`) | Home brief merging every desk's open items by days of slack. Three desks as `srcdoc` iframes: Renewals (today, accounts, activity; website quote requests; quotes side by side; supplementals prefilled), Service (certificates, notices, policy changes), Bills (agency-bill invoices, remittance, commission math, payment portals, records). Desks report with `postMessage({type:"desk-summary"})`. State in `localStorage`; website requests arrive through the `universal-intake-v1` key | The staff side. Keep the shell and screens, move data to the server, add two desks |
| Older desk + client portal | Cloudflare Worker `universal-agency-demo` with D1 | The only real backend so far: `POST /api/quotes`, `GET /api/requests`, `POST /api/requests/:id/reply`, hashed workspace token, idempotent request ids, size and count caps, 7-day retention, same-origin check | Its validation, idempotency and caps move into the new API. Stays up as the outreach demo until replaced |
| Quote calculator | `insurance-outreach/quote-demo/index.html` (agency-quote-demo.vercel.app) | Auto, home, renters, life, general liability and BOP, workers comp, commercial auto, special event; sample rate tables from published 2026 averages; three sample carriers; EN/ES; "Send request" sends nothing | The public widget; rates and carriers become office settings; requests post to the desk |
| Tax document upload | `taxdocs-outreach/demo/index.html` (tax-docs-demo.vercel.app) | Front desk view and client phone view; W-2, 1099-NEC, 1099-INT; preparer check; mock tax software screen; EN/ES | Client upload page plus the Tax documents desk; the mock screen becomes the CrossLink data sheet and fill step |
| Reading documents with Claude | ProfitPlus `src/lib/extraction.ts`, `scanPipeline.ts`; `invoice-automation/invoice_extractor.gs` | Photo in, JSON out against a schema | Pattern for the form reader (model and settings below) |

**First thing to do:** put the Office Desk source in git. Today the only copy is a Vercel deployment.

## Architecture
Same stack as ProfitPlus, so patterns and know-how carry over: Next.js on Vercel, Supabase (Postgres with row-level
security, Auth, private Storage), Claude API on the server only.

```
 Agency website (any host)                      Office (staff phones and PCs)
  <script src=".../embed/quote.js">              desk.<domain>  login + two-step sign-in
  "Upload tax documents" link                          │
        │                                               │
        ▼                                               ▼
 ┌──────────────────── Next.js app on Vercel (one deploy) ────────────────────┐
 │ /q/<office>       public quote calculator (also served as the embed)       │
 │ /u/<token>        client's upload page (personal link, expires)            │
 │ /desk             Office Desk shell + desks (staff only)                    │
 │ /api/...          intake, desk data, uploads, reading queue, hand-off       │
 └─────────────────────────────┬──────────────────────────────────────────────┘
          Supabase: Postgres (RLS on every table, office_id on every row), Auth (staff, MFA),
          private bucket "tax-docs" (encrypted at rest, links that expire in minutes)
          Claude API (zero data retention requested): reads one form into checked fields
          Email: Resend from the agency's domain (or their mailbox)
          CrossLink (no API): data sheet; Chrome extension (Online) or Windows fill helper (Desktop)
```

Why Supabase over the existing Cloudflare worker: tax documents carry Social Security numbers, so the system needs
staff accounts with two-step sign-in, row-level access rules, a private file store with short-lived links, backups and an
audit log. Supabase gives those and Michael already runs it. The worker's good parts are small and move as code.

### Bringing the existing screens over without a rewrite
1. A script (not a person or an agent reading 345 KB) splits the single file into `shell`, `renewals`, `service`,
   `bills` (today JSON strings in `PAGES`) and pulls out the helpers copied into every page (`toCents`, `formatCents`,
   `toBps`, `commissionFromRate`, `addBusinessDays`, `toast`, `queueSend`, `precheck`) into one tested module.
2. Tests pin today's behavior first (same inputs, same outputs), then the code moves.
3. A store client replaces `localStorage`: load from `/api/desk/<desk>`, save changed records one by one, so two staff
   can work at once.
4. The `universal-intake-v1` key is replaced by real quote requests.
5. The `desk-summary` messages and the home brief stay as they are; the two new desks report the same way.
6. Screens move to React one at a time, only when one needs it. Never a big-bang rewrite.

### One client record
A person or business that is both an insurance client and a tax client is one client. The client page shows policies,
renewals, quote requests and this season's documents together.

### Data model (first cut)
| Table | Holds | Notes |
|---|---|---|
| `offices` | Name, branding, languages, carriers, lines offered, rate settings, retention days, tax software (`crosslink_desktop` / `crosslink_online`), fill route (sheet, extension, helper) | One row per agency; everything else carries `office_id` |
| `staff` | Name, role (`owner`, `agent`, `preparer`, `front_desk`), MFA on | Roles decide which desks show |
| `clients` | Person or business, contact, language | The shared record |
| `policies`, `renewals`, `renewal_tasks`, `carrier_quotes` | Renewals desk | From today's Renewals state |
| `service_items` | Certificates, notices, policy changes | Service desk |
| `agency_bills`, `remittances`, `commission_rules` | Bills desk | Money in integer cents, rates in basis points (as the desk already does) |
| `quote_requests` | What the calculator collected, the ballpark shown, language, source (website, phone), status | Idempotent by request id |
| `tax_seasons` | Client, tax year, status (invited, waiting, documents in, checked, handed to CrossLink) | One per client per year |
| `tax_documents` | Storage path, form type, fields read, confidence per field, the two reads' disagreements, who checked it and when, hand-off status (sheet printed, filled by extension or helper, and by whom) | Tax ID numbers encrypted, shown masked |
| `upload_links` | Token hash, client, season, expiry, uses | Personal links |
| `messages` | Emails sent and received per client | Never contains numbers from a tax document |
| `activity` | Every action: who, what, when, including every view or download of a tax document | Append-only |

## The three pieces in detail

### 1. Quote calculator (public)
- Same questions and screens as the demo. Rates, carriers and lines come from office settings, not code.
- Every result is a clearly marked ballpark an agent confirms: never an offer, never bindable.
- Collects only what an agent asks first. No Social Security, driver's license or payment details, ever.
- "Send request" posts to `/api/intake/quote` with a request id made in the browser (a retry never makes two requests).
  Spam control: Cloudflare Turnstile, per-IP and per-office rate limits, the worker's size caps, an allowlist of the
  office's own website domains.
- The request lands on the **Quote requests** desk and the home brief, with a reply drafted in the client's language;
  "Start a quote file" (already built in Renewals) turns it into a file with the answers filled in.
- Embed: one `<script>` tag that opens the calculator in an iframe, or a plain link to `/q/<office>`.
- Phone mode in the desk: same calculator, saved with source `phone` and the staff member's name.

### 2. Tax document upload (client side, plus the desk)
Client side:
- The office invites clients from the desk (one at a time or the whole client list at season start). Each gets a personal
  link by email. The public site also has "Upload your tax documents" for new clients: name, phone, email; the office
  confirms the person before anything they send is read.
- Phone-first page, English or Spanish: photo or PDF, one per form, "received", done. It shows what the office still
  needs (the season list). It never shows the numbers read. Links expire at season end and can be revoked.
Desk side (**Tax documents** desk):
- Today: documents waiting for a check, clients still missing documents (compared with last season), links unused.
- Open a document: photo on one side, fields on the other with box numbers; fields where the two reads disagree or a
  check failed are marked. The preparer fixes and ticks "checked against the document". Nothing is handed off unchecked.
- Front desk scanning: the same reader from a desk phone or scanner, filed to the client.

### Reading forms with Claude, every form (replaces the pasted research's code, which used an old model and free-text JSON)
- Model: **Claude Opus 5.5** (`claude-opus-5-5`), effort `high`, adaptive thinking, through the official TypeScript SDK.
  Output is constrained with structured outputs (`client.messages.parse` with `output_config.format` from a Zod schema),
  so the reply always parses; no "return only JSON" prompt tricks. The server-side refusal fallback is enabled, and a
  `refusal` stop reason marks the document for manual entry.
- One Zod schema per form, by box number (W-2 boxes 1 to 20 including 12a to 12d codes and state lines; 1099-NEC boxes
  1 to 7; and so on), not one flattened "amounts" object. Money is read as text and converted to integer cents in code.
  Launch set, by how often offices see them: W-2, 1099-NEC, 1099-INT, 1099-DIV, 1099-R, SSA-1099, 1099-G, 1099-MISC,
  1099-K, 1098, 1098-T, 1098-E, 1095-A, driver's license or ID (name and address only). Anything else is filed as
  "other", shown to the preparer, and never guessed.
- A first quick step decides which form a page is (and splits two-up W-2 copies and multi-page PDFs) before the read.
- **Two independent reads per document** (quality over cost: an estimated 10 to 15 cents a document at Opus 5.5's
  $4 / $20 per million tokens; the evaluation measures the real number before launch). Any field the
  two reads disagree on is marked for the preparer. Code checks run on every read: box arithmetic and limits (Social
  Security wages and tax against the yearly cap and 6.2%, Medicare 1.45%), EIN and TIN formats, tax year present,
  state codes valid.
- The full Social Security number is read only to fill the encrypted field; screens show the last four.
- Measured, not assumed: an evaluation set of made-up forms (see the orchestration plan) scores every field, and a
  reader change ships only if the score holds.

## Security and compliance (non-negotiable for the tax side)
- Tax preparers fall under the FTC Safeguards Rule (GLBA): a written security plan, two-step sign-in for staff,
  encryption in transit and at rest, access by role, logs. IRS Publication 4557 is the checklist.
- Documents live only in a private bucket; staff see them through links that expire in minutes; every view and download
  is logged. Tax ID numbers are encrypted in the database and masked on screen.
- No document data in logs, error reports, emails or Zapier. Emails say "a document was received", never numbers.
- Claude API: a dedicated workspace and key for this product, server side only; request **zero data retention** from
  Anthropic for it (Opus 5.5 can run under it). Never log request bodies or base64 files.
- Photos deleted a set number of days after hand-off (office setting); fields follow the office's record-keeping rule.
- Backups, and a tested restore before the first real document arrives.
- Insurance side: quote requests hold contact details only.

## Build order and dates
Tax season drives the dates: W-2s reach clients by Jan 31 and filing starts in late January, so the tax upload must be
working by mid-January 2027. The quote calculator is the smallest step and proves the intake path first. Task-level
detail, waves and agent assignments: `docs/ORCHESTRATION.md`.

| Phase | Dates | What | Done when |
|---|---|---|---|
| 0. Foundation | Nov 30 - Dec 4 | Repo scaffold, desk source into git and split, checks and scripts, pinned behavior tests, feasibility checks | The three demos build from one repo; `scripts/check` passes |
| 1. Backend and staff login | Dec 1 - Dec 11 | Supabase schema with RLS, staff login with two-step sign-in, roles, desk shell behind login, desk store client, activity log | A staff member signs in and the desk loads from the server |
| 2. Quote calculator live | Dec 7 - Dec 18 | Settings-driven rates, intake API, Quote requests desk, EN/ES replies, embed, phone mode | A request from a test page shows up on the desk and gets a reply |
| 3. Tax upload and reader | Dec 14 - Jan 8 | Upload links, client page, private storage, reader with two reads and checks, Tax documents desk, season list, reminders | A test client uploads a made-up W-2 from a phone and a preparer checks it |
| 4. CrossLink hand-off | Jan 4 - Jan 13 | Rung 1 (data sheet and files) for every form; the Chrome extension too if Q1 is Online | A checked document set goes into a CrossLink return without anyone reading paper |
| 4b. Desktop fill helper | Late Jan - Feb | Only if Q1 is Desktop and CrossLink has no import (rung 3): record the screens at the office, build and test the helper | The preparer fills a W-2 screen with one click and the review shows every value right |
| 5. Security pass and pilot | Jan 11 - Jan 22 | Independent security review, restore test, made-up-document dry run at the office, then real clients | Universal Agency uses it on real returns |
| 6. Desks on real data | Feb - Mar | Renewals, Service, Bills on the server; import of their policies and carriers; one client page; cross-sell; client portal | The whole desk runs on their data |

## Open questions
Michael answers these with the office. Each has a default so work does not stop. The ones that block a phase are marked.

| # | Question | Default until answered |
|---|---|---|
| Q1 | **CrossLink Desktop (1040) or CrossLink Online?** Which year's version? (decides extension vs Windows helper) | Rung 1 only until answered |
| Q2 | Do clients use TaxPassApp.com today? We will ask them to send documents through our page instead and keep TaxPass for signatures and refund status; is the office fine with that? | Our upload page |
| Q3 | Do their tax clients need Spanish? | Our pages in English and Spanish |
| Q4 | **Ask CrossLink support (800-345-4337):** is there a partner or developer program, an API, or an import file format for W-2/1099 data? Does their Zapier app have any action that writes into CrossLink? Can Desktop attach files to the Document Archive from a folder? | Assume no; rung 1, then 2a or 2b |
| Q5 | Which agency management system and carriers do they use? Where would the renewals list come from? | Desks keep sample data until Phase 6 |
| Q6 | Who runs their website; can we add one script tag or a subdomain? | A link to `/q/universal` |
| Q7 | How long to keep document photos after hand-off? | 30 days |
| Q8 | Staff names, roles, who checks documents | One owner login to start |
| Q9 | Calculator prices: published-average sample tables, or ranges they give per carrier? | Sample tables, marked as a ballpark |
| Q10 | Package price; is the calculator or upload also sold alone? | Michael decides; nothing in code depends on it |
| Q11 | Zero data retention: will Michael request it from Anthropic for this product's workspace? | Requested before the first real document; made-up documents only until then |

## After launch
- Point outreach demo links (`INSURANCE_DEMO_BASE`, `TAX_DEMO_URL`) at the new demo office; update Citadel's pitch notes
  so insurance and tax read as one package. For CrossLink offices, pitch a checked read of every form, the front door,
  the season list and the insurance link; never claim a CrossLink integration (there is no API; we fill its screens).
- Add `CrossLink` to the outreach guardrail's list of tax software names.
- DMV: a third public piece (document checklist and upload) fits the same pattern if they want it.
- Voice agent pairing: a missed call books a quote appointment on the same Quote requests desk.

## Sources (checked Nov 28, 2026)
- CrossLink TaxPassApp.com job aid: https://crosslinktax.com/wp-content/uploads/2025/01/2025_CrossLink_TaxPass_Mobile_Site_Job_Aid.pdf
- CrossLink Agent Intelligence: https://www.crosslinktax.com/ai/
- CrossLink Zapier page: https://www.crosslinktax.com/zapier/ and integrations: https://www.crosslinktax.com/integrations/
- CrossLink workflow article: https://www.crosslinktax.com/blog/how-to-automate-multi-client-tax-workflows/
- CrossLink Document Archive (delete scanned documents): https://crosslinktax.atlassian.net/wiki/spaces/CSC/pages/1869286028
- CrossLink 2025 manual: https://www.crosslinktax.com/wp-content/uploads/2024/12/2025_CrossLink_Manual.pdf
- CrossLink 2025 tutorials: https://www.crosslinktax.com/wp-content/uploads/2024/12/2025_CrossLink_Tutorials.pdf
- CrossLink products (integrations listed): https://www.crosslinktax.com/products/
- SmartWiz, a third party filling CrossLink Online by Chrome extension: https://smartwiz.ai/guides/ai-tax-prep-crosslink-online
