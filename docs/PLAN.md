# Agency Desk: a workflow layer over the agency's own systems

Plan written Nov 28, 2026; revised the same day for CrossLink, for our own reader on every form, and (this version) for
the **facilitator principle**. Status: wave 0 built; nothing handles real data yet. How the build is run (agents, cards,
scripts, keys): `docs/ORCHESTRATION.md`.

First customer: Universal Agency Insurance & Tax Services, Watsonville (insurance, tax and DMV under one roof).
The product is built so it can be set up for other agencies later.

## The principle: we are not the database
The agency already has its systems of record, and we do not replace or copy any of them:

| System | What lives there | How we reach it |
|---|---|---|
| **QQCatalyst** (Vertafore agency management) | Clients, policies, renewals, notes, tasks, documents | Its API (other vendors such as Levitate, Sonant and Sembley integrate with it: search customers, read policies and policy details). Access is likely through Vertafore's partner program: to confirm (Q5) |
| **BTIS** (and other carrier or wholesaler portals) | Quotes, applications, binds | No public API (checked). **Email tracking only** (Michael's decision, Nov 28): their emails (quote ready, bind confirmed, documents needed, renewal) move the work-list row; staff still work in the BTIS portal themselves. Quoting APIs from other carriers and platforms are researched in AD-016 |
| **CrossLink** | Tax returns, client tax data, Document Archive | No public API (checked). The browser extension (CrossLink Online) or Windows fill helper (Desktop), or the data sheet |
| **The office mailbox** (Google Workspace or Microsoft 365, Q4) | Carrier replies, loss runs, renewal offers, client replies, agency-bill invoices | Read through the provider's API with the office's consent (as the original Office Desk did with its email scan); drafts sent only on a person's click |

Agency Desk **automates the work between those systems and tracks the paperwork**: what is pending, what came in,
what is due, who has it. It reads from their systems when a person needs the details, does the work (read a document,
draft the email, fill the form, check the math), writes the result back into the system of record where an API allows,
and keeps only a **work list** that points at records elsewhere.

### What Agency Desk keeps, and what it never keeps
| Kept | Detail | How long |
|---|---|---|
| **Work list** | One row per piece of work (a renewal, an application, a loss-run request, a quote request, a tax client's season): type, status, due date, who has it, next step, a short label (the insured's or client's name), and **references** to the real records (QQCatalyst contact and policy IDs, BTIS submission number, email message ID, CrossLink return reference) | While open, then a set time after it closes (office setting, default 12 months) |
| **Paperwork checklist** | Which documents are expected and which arrived: "W-2 from Sample Employer: received", "loss runs from Carrier B: requested Jan 5". Form types and issuer names only; **no amounts, no tax ID numbers** | Same as the work list |
| **Activity log** | Who did what and when, with references; no document content, no numbers | Per the office's written security plan (default 3 years) |
| **Connections** | The office's OAuth tokens for its mailbox and QQCatalyst, encrypted with a server key | Until the office disconnects |
| **Office settings** | Carriers, lines, calculator rates, branding, languages, retention | Always |

| Held only in transit (encrypted, deleted automatically) | Deleted when |
|---|---|
| Tax documents a client uploads, and the numbers read from them | Once checked and in CrossLink (filled or attached), or after 7 days at most, whichever comes first |
| Social Security and EIN numbers | Never written to the database: kept encrypted in the transit record only until the CrossLink fill, then deleted. The work list shows at most the last four for matching |
| A quote request from the website (contact and answers) | Once it is in QQCatalyst as a prospect (Q5) or delivered to the office mailbox, then only the work-list row remains |
| An email attachment being read (loss run, renewal offer, agency bill) | After it is read and the result is on the work list; the email itself stays in their mailbox |

| Never kept | |
|---|---|
| Copies of clients, policies, renewals or quotes from QQCatalyst or BTIS | Read live when a person opens the item; never stored |
| Email bodies | Read when needed; the mailbox stays the record |
| Tax amounts, Social Security numbers, document images after hand-off | |

**What to tell the office (accurate):** "Agency Desk keeps a to-do list that points at your records in QQCatalyst,
CrossLink, BTIS and your email. It moves documents and fills forms between them, holds a document only while moving
it, and deletes it once it is in CrossLink or QQCatalyst. It never keeps Social Security numbers or tax amounts."
Holding documents briefly still counts as handling customer information, so the security rules below still apply
(the FTC Safeguards Rule covers service providers too). It is not accurate to say it never touches customer data.

## What the agency gets
| Piece | Who uses it | Does |
|---|---|---|
| **Office Desk** | Staff (login with two-step sign-in) | One home list, most overdue first, built from the work list and live reads: Renewals, Applications and quotes (BTIS and carriers), Service, Bills, Quote requests, Tax documents. Opening an item shows live details from QQCatalyst, the email thread or the transit record |
| **Quote calculator** | Website visitors (public); staff on a call | Ballpark from sample or office rates; the request goes to QQCatalyst as a prospect (Q5) or to the office mailbox, and onto the work list |
| **Tax document upload** | Tax clients (personal link) and the front desk | Phone-first upload in English and Spanish; our reader on every form; preparer check; into CrossLink; then deleted |
| **Browser extension** | Preparer, in Chrome, only if they use CrossLink Online | Fills the open CrossLink Online return from the checked numbers, then shows what it filled. (No portal filling for BTIS or carriers: too fragile for the value; BTIS is tracked by email) |
| **Windows fill helper** | Preparer, only if they use CrossLink Desktop | Types checked numbers into CrossLink Desktop's screens |

## How each workflow runs
**Renewals and loss runs.** The email scan reads new mail in the office mailbox (Opus 5.5 at low effort sorts each
message; documents get the full reader). A renewal offer or a loss run becomes or updates a work-list row with the due
date and a reference to the email and the QQCatalyst policy. The desk drafts the follow-up (loss-run request,
re-shop, client notice) in English or Spanish; a person reviews and sends from their own mailbox. Where QQCatalyst's
API allows, a note or task goes onto the client's record there, so QQCatalyst stays complete.

**Applications and quotes (BTIS and carriers).** Submissions are tracked by reference (BTIS submission number, carrier
email thread). The email scan recognizes BTIS and carrier emails (quote ready, more information needed, bound, policy
issued, renewal) and moves the row along with its due date; staff still submit in the BTIS portal themselves. Quotes side
by side are read live from the quote emails when a person opens them. If AD-016 finds a quoting API the agency can use
(through its carrier appointments), quotes from it are read live the same way and never stored.

**Website quote requests.** The calculator posts to our server, which recomputes the ballpark, sends the request to
QQCatalyst as a prospect (or to the office mailbox until Q5 is settled), keeps the work-list row, and deletes the
transit copy once delivered.

**Agency bills.** Invoices from carriers and wholesalers arrive by email. The reader checks the commission math against
the office's commission rules; the work-list row holds paid or unpaid, the amount due (the agency's own money, not a
client's) and the reference to the invoice email. The invoice stays in the mailbox.

**Tax season.** A tax client's season is a work-list row with a paperwork checklist. Clients upload through their
personal link (or the front desk scans). Our reader reads every form twice, code checks the arithmetic, the preparer
checks every flagged value against the photo, and the numbers go into CrossLink. Then the document and its numbers are
deleted; the checklist keeps "W-2 from Sample Employer: in CrossLink, Jan 22". Next season's checklist is built from
this season's list of form types and issuers, never from amounts.

## CrossLink (checked Nov 28, 2026)
| Feature | Fact | Source |
|---|---|---|
| **No public API** | No developer docs, partner program or import format for data or files. A third-party AI tool (SmartWiz) fills CrossLink Online with a Chrome extension and says "CrossLink Desktop is not supported" | Search; CrossLink manual and tutorials 2025; smartwiz.ai |
| **TaxPassApp.com** (included) | CrossLink's own client site; files go to the return's Document Archive through TaxPass Retrieval (Desktop) or Import Mobile Returns (Online). Can stay in use for remote signatures and refund status | TaxPass job aid |
| **Agent Intelligence** (included; **we do not use it**: Michael's decision, for quality we control and measure) | "Advanced OCR" for IDs, W-2, 1099-K, 1099-R, SSA-1099 | crosslinktax.com/ai |
| **Zapier** | Listed, but no published events or fields; unverified | crosslinktax.com/zapier |

### How checked numbers reach CrossLink
| Rung | How | Fits | When |
|---|---|---|---|
| **1. Data sheet and files** | Every checked number in CrossLink's input-screen order beside the photo, and the files named for the Document Archive; the preparer types from it | Both | First version |
| **2a. Browser extension** | "Fill from Agency Desk" fills the open return's fields from the transit record, then shows what it filled | Online | If Q1 is Online |
| **2b. Windows fill helper** | Types into a recognized CrossLink Desktop screen, stops on anything unexpected; the preparer reviews | Desktop | After the pilot |
| **3. A CrossLink import** | Only if CrossLink support confirms one (Q2) | Both | Ask first |
| **4. Zapier** | Only if verified in the office's own account; identity and status only, never tax numbers | Both | Only if verified |
Never call any of this a certified, approved or partner integration.

## Reading documents with Claude
- Model: **Claude Opus 5.5** (`claude-opus-5-5`), official TypeScript SDK, adaptive thinking, structured outputs
  (`client.messages.parse` with the Zod schemas in `packages/core/src/contracts/tax-forms.ts`), server-side refusal
  fallback. Effort `high` for tax forms, loss runs, renewal offers and invoices; `low` for sorting email.
- Tax forms: one schema per form by box (14 forms in the launch set), money read as printed text and converted to cents
  in code, a classification step first (form type, two-up copies, multi-page files), **two independent reads** with
  every disagreement flagged, code checks (social security 6.2% and wage base, Medicare 1.45%, formats, tax year).
  Anything outside the set is "other" and goes to the preparer.
- Estimated 10 to 15 cents per tax document; the evaluation set (made-up forms) measures it and the accuracy before launch.
- Request zero data retention from Anthropic for this product's workspace before any real document (Q8).

## Architecture
```
 Agency website                     Office (staff browsers, Chrome extension, optional Windows helper)
  quote calculator embed  ─┐                       │
  tax upload link         ─┤                       ▼
                           ▼        Next.js on Vercel: public pages, desk, API, connectors, reader queue
                 ┌──────────────────────────────────────────────────────────────────────┐
                 │ Supabase: work list, checklists, activity, connections (encrypted),   │
                 │ office settings; transit records + transit bucket (encrypted, TTL)    │
                 └──────────────────────────────────────────────────────────────────────┘
     reads/writes │ QQCatalyst API     reads │ Office mailbox API (Gmail or Microsoft Graph)
        fills via │ browser extension: CrossLink Online; Windows helper: CrossLink Desktop (BTIS: email tracking only)
                  │ Claude API (reader), Resend (outgoing system email only: upload links, reminders)
```
- **Connectors** (`packages/connectors`): one module per system with the same shape: `read(ref)` returns live details
  (never persisted), `writeBack(ref, change)` where the system allows, and `scan()` for the mailbox. Each records only
  references and statuses on the work list.
- **Transit store**: an encrypted record plus a private bucket object, each with an expiry; a scheduled purge deletes
  anything expired, and every hand-off deletes immediately. Tests prove nothing outlives its expiry.
- **The legacy desk screens** stay, but their data layer changes: instead of saving whole cases in `localStorage`
  (or in our database), each desk reads the work list and fetches live details from the connectors when an item opens.

### Data model
| Table | Holds |
|---|---|
| `offices` | Settings: carriers, lines, calculator rates, branding, languages, retention, tax software, fill route |
| `staff` | Name, role (`owner`, `agent`, `preparer`, `front_desk`), MFA |
| `connections` | Per office and system: encrypted OAuth tokens, scopes, status, last sync |
| `work_items` | Type, status, due date, assignee, next step, short label, language, created/closed |
| `work_refs` | Per work item: system (`qqcatalyst`, `btis`, `carrier`, `email`, `crosslink`), external ID, link |
| `checklist_items` | Per work item: expected document (form type, issuer or carrier name), status, dates |
| `transit_records` | Encrypted payload (read values, contact details), storage path, expiry, purpose; deleted on hand-off |
| `commission_rules` | The office's commission rates (basis points) for checking agency bills |
| `activity` | Append-only: who, what, when, references; no content |

## Security and compliance
- Staff two-step sign-in; access by role; row-level security on every table; office A never sees office B.
- Transit data encrypted with a server key; private bucket; links that expire in minutes; automatic purge; nothing
  in logs, emails or error reports. Connection tokens encrypted.
- Read-only scopes wherever possible (mailbox read; QQCatalyst read, plus write only for notes and tasks if allowed).
  Email is sent from the office's own mailbox only on a person's click.
- IRS Publication 4557 and the FTC Safeguards Rule: we supply our part of the office's written security plan
  (what we hold, for how long, how it is protected, how they disconnect us).
- Backups of the work list; a tested restore before the pilot. Transit data is deliberately not backed up long term.

## Build order and dates
Tax season still drives the dates; the email scan and QQCatalyst connector follow once access is confirmed.

| Phase | Dates | What | Done when |
|---|---|---|---|
| 0. Foundation | done Nov 28 | Scaffold, legacy demos, scripts, contracts | Full check passes |
| 1. Backend and staff login | Dec 1 - Dec 11 | Schema (work list, transit, connections, activity) with RLS, staff login, desk shell reading the work list, transit store with purge | A staff member signs in; transit data provably expires |
| 2. Quote calculator live | Dec 7 - Dec 18 | Settings-driven rates, intake API, delivery to the office mailbox (QQCatalyst later), Quote requests on the desk | A test request reaches the mailbox and the work list; the transit copy is gone |
| 3. Tax upload and reader | Dec 14 - Jan 8 | Upload links, client page EN/ES, reader on every form, checklist, Tax documents desk | A test client uploads a made-up W-2 and a preparer checks it |
| 4. CrossLink hand-off | Jan 4 - Jan 13 | Data sheet for every form; extension if Online | Numbers into a CrossLink return, then the document is deleted |
| 5. Security pass and pilot | Jan 11 - Jan 22 | Independent review, restore test, dry run with made-up documents, then real clients | Universal Agency uses it on real returns |
| 6. Email scan and QQCatalyst | Feb - Mar | Mailbox connector and sorting (including BTIS and carrier email tracking), QQCatalyst connector (read, notes and tasks), Renewals, Applications, Service and Bills desks on live reads; a quoting API if AD-016 finds one the agency can use | The insurance desks run on their real mail and QQCatalyst with nothing copied |
| 6b. Desktop fill helper | Late Jan - Feb | Only if Q1 is Desktop and no CrossLink import exists | One-click fill reviewed by the preparer |

## Open questions
| # | Question | Default until answered |
|---|---|---|
| Q1 | **CrossLink Desktop or Online?** | Data sheet only |
| Q2 | Ask CrossLink support (800-345-4337): API, partner program, import format, Zapier actions, folder import | Assume none |
| Q3 | Do their tax clients need Spanish? Are they fine moving uploads from TaxPass to our page (TaxPass stays for signatures)? | Our page, EN/ES |
| Q4 | **Office email: Google Workspace or Microsoft 365?** Their admin approves our read access (for Google, an app inside their own Workspace avoids Google's public-app review) | No email scan until set up |
| Q5 | **QQCatalyst API access:** does the agency's QQCatalyst plan include API access, or do we apply to Vertafore's partner program (Vertafore 800-444-4813)? What can it write (notes, tasks, prospects, attachments)? | Read nothing from QQCatalyst; deep links only; quote requests to the mailbox |
| Q6 | **Which carriers and wholesalers is the agency appointed with besides BTIS?** (decides which quoting APIs in AD-016 can return real quotes) Which BTIS emails do they get at each step? | Email tracking for BTIS; sample-rate calculator |
| Q7 | How long to keep closed work-list rows and the activity log? | 12 months and 3 years |
| Q8 | Zero data retention requested from Anthropic for this workspace? | Made-up documents only until then |
| Q9 | Calculator prices: sample tables or their own ranges? | Sample tables, marked as a ballpark |
| Q10 | Staff names and roles; who checks tax documents | One owner login to start |
| Q11 | Package price | Michael decides |

## Sources (checked Nov 28, 2026)
- CrossLink: TaxPass job aid https://crosslinktax.com/wp-content/uploads/2025/01/2025_CrossLink_TaxPass_Mobile_Site_Job_Aid.pdf ·
  Agent Intelligence https://www.crosslinktax.com/ai/ · Zapier https://www.crosslinktax.com/zapier/ ·
  products https://www.crosslinktax.com/products/ · 2025 manual and tutorials (crosslinktax.com/wp-content/uploads/2024/12/) ·
  SmartWiz https://smartwiz.ai/guides/ai-tax-prep-crosslink-online
- QQCatalyst integrations: Azuqua connector reference https://learn.azuqua.com/connector-reference/qqcatalyst ·
  Levitate https://help.levitate.ai/article/111-levitate-qqcatalyst-integration · Sonant https://www.sonant.ai/integrations/qqcatalyst ·
  Sembley https://intercom.help/sembley/en/articles/14465331-qqcatalyst-integration · Vertafore QQCatalyst data sheet
  https://www.vertafore.com/sites/default/files/documents/QQCatalyst%20data%20sheet.pdf
- BTIS: portal and integrations (Ask Kodiak, Appulate, IVANS), no public API found:
  https://www.globenewswire.com/news-release/2021/05/25/2235781/0/en/btis-adopts-ask-kodiak-platform-for-appetite-and-eligibility.html ·
  https://www.insurancejournal.com/services/newswire/2018/02/12/480045.htm · https://marketplace.btisinc.com/norbieLink/
