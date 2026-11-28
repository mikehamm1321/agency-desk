# Connector facts: QQCatalyst, BTIS, office mailbox (AD-015)

Researched 2026-11-28 by a read-only researcher. Facts only. Each claim has a link and a short quote.
"Vendor" means vendor marketing or a press release. "Not found" means searched and nothing public turned up.
Pages were read through a summarizing fetch tool, so quotes are as returned by it; re-check wording before quoting in customer material.

## 1. QQCatalyst API

### 1.1 Does a third-party API exist, and how access is granted
- **Yes, a documented API exists.** Its docs site is https://api.qqcatalyst.com/ ("Getting Started With the QQCatalyst API"). It says integrators "will need to register with QQ Solutions as an API partner."
- **Partner start:** contact `OrangePartnerProgram@vertafore.com` (same page, https://api.qqcatalyst.com/). After registration the partner receives "security tokens and credentials."
- **Each agency must also grant access.** Same page: each agency customer must grant the partner's app access to its own Catalyst account.
- **Enterprise access:** https://api.qqcatalyst.com/Home/Authentication: "Enterprise API access would require an API key and API secret provided from Vertafore." and "your organization should provide a list of IP addresses that would connect to QQCatalyst API servers."
- **Whether an agency can use the API directly (no partner program):** not found. The docs are written for partners; "Enterprise API access" is not defined on the pages read.
- **Orange Partner Program (vendor):** Vertafore's blog https://www.vertafore.com/resources/blog/get-know-vertafores-orange-partner-program says partners are "tested and receive the Vertafore recommendation." It gives no application steps and no cost; it does not mention QQCatalyst or NetVU. Press release: https://vertafore.com/resources/press-releases/vertafore-announces-orange-partner-program-propel-customer-innovation (vendor).
- **NetVU:** only appears as a link in Vertafore's navigation (same blog). What it grants for QQCatalyst: not found.
- **Fee or agreement for production access:** not found. The only cost mentioned is the sandbox fee below.

### 1.2 Authentication
- OAuth2 for third-party apps. Endpoints (https://api.qqcatalyst.com/Home/Authentication): "Authorize: https://login.qqcatalyst.com/oauth/authorize" and "Token: https://login.qqcatalyst.com/oauth/token".
- Same page: "All API consumer applications are required to authenticate and authorize both the application and the user." So both the app (partner credentials) and the agency user are authorized.
- A search-result summary of the docs also mentions an `Authorization` header of base64 `clientid:clientsecret` and test bearer tokens at `https://app.qqcatalyst.com/apideveloper`. Not confirmed by a direct page read; treat as unverified.

### 1.3 Sandbox
- https://api.qqcatalyst.com/: "We will also set you with a sandbox Catalyst account (for a nominal annual fee)." Amount: not found.

### 1.4 Endpoints (from https://api.qqcatalyst.com/, summarized by the fetch tool; confirm against the live docs)
| Need | What the docs list |
|---|---|
| Customers/contacts | Update Customer (customers and prospects), Customer Detail Summary, customers modified or created within a date range |
| Policies | Policy Info, policies modified or created in a date range, Update Policy, Policy Summary Details |
| Renewals | A "Renew" action endpoint; no separate renewals query listed |
| Notes | Contact Notes, Policy Notes, Insert or Update Note |
| Tasks | Employee, Contact and Policy task lists; task update |
| Prospects/leads | No dedicated leads endpoint listed; prospects appear through Update Customer |
| Attachments | Get, update, delete Policy Attachments; File Upload; Contact Files |
- Creating a brand-new customer or prospect: Azuqua lists "Create Customer" (see 1.6), so some create path exists; the official docs page read lists "Update Customer". Not confirmed which official endpoint creates one.

### 1.5 Rate limits
- https://api.qqcatalyst.com/: "Maximum admitted 60 requests per Minute" per endpoint per QQID/tenant (over the limit returns 401). PolicyInfo raised to 120 per minute in version 5.0.5.

### 1.6 What known integrators say
- **Azuqua** (connector reference, https://learn.azuqua.com/connector-reference/qqcatalyst): actions Create Customer, Create Note, Create Task, Download File, Read Customer Details/Notes/Policies, Read Policy Details, Search Customers, Search Employees, Update Task, Upload File ("attaches it to a contact"), plus "Make an authenticated HTTP request to the QQCatalyst API." Auth method and rate limits: not stated there.
- **Levitate** (https://help.levitate.ai/article/111-levitate-qqcatalyst-integration, vendor): "secure API connection"; needs at least one QQCatalyst user; syncs contact info, producer/CSR ownership, birthdays and policy expiration dates, tags, status; "Only contacts modified in the past 2 years sync." Credentials, Vertafore approval, cost: not stated.
- **Sonant** (https://www.sonant.ai/integrations/qqcatalyst, vendor): two-way API; reads client and policy info during calls; writes back "structured notes and tasks pushed into QQCatalyst." Prerequisites not stated.
- **Sembley** (https://intercom.help/sembley/en/articles/14465331-qqcatalyst-integration, vendor): connect via Settings, Integrations, QQCatalyst, "complete authentication." Reads insureds (including SSN/FEIN), vehicles, drivers, premises, policies. Writes insureds directly ("Send to QQCatalyst"). Vehicles, drivers, premises and policies go by file download from Sembley and manual upload through QQCatalyst "Import List" (so those are not written by API in Sembley's flow).
- **Not found:** how any of these four got Vertafore approval, or what they paid.

### 1.7 Note for Agency Desk
Some partner products read tax IDs from QQCatalyst (Sembley). Our rule is never to store SSN/EIN, so a connector must not request or persist those fields.

## 2. BTIS

### 2.1 API, partner feed or download
- **Public API:** not found.
- **IVANS:** BTIS selected IVANS **Markets** (appetite communication), not IVANS Download. Press release (vendor): https://ivans.com/news/press-releases/2021/btis-to-automate-distribution-with-ivans: BTIS "has selected IVANS Markets to automate appetite communications" to independent agencies. The release does not mention IVANS Download. Whether BTIS sends policy or quote data by IVANS Download: not found.
- **Ask Kodiak:** BTIS adopted it for appetite and eligibility (vendor press release: https://www.globenewswire.com/news-release/2021/05/25/2235781/0/en/btis-adopts-ask-kodiak-platform-for-appetite-and-eligibility.html). Not a feed for agencies as far as the page shows; agency data feed: not found.
- **Appulate:** Workers' Comp submissions through Appulate fill BTIS's rating system (press release, 2018, vendor: https://www.insurancejournal.com/services/newswire/2018/02/12/480045.htm). The release does not say whether it is a feed, API, download or email. Producers "register through Appulate's BTIS sign-in page."
- **Any agency data download or feed from BTIS:** not found.

### 2.2 Emails BTIS sends at each step (quote, bind, documents needed, renewal)
- **Not found.** No public page lists BTIS system emails, their subjects, senders or contents. Searches returned nothing for quote-ready, bound, documents-needed or renewal emails.
- What BTIS does publish about email (NorbieLink launch page, vendor: https://marketplace.btisinc.com/norbieLink/): the agency admin creates accounts; users get "a welcome email" with password and MFA setup; training materials and webinar details "to be sent by email before launch". These are onboarding emails only.
- BTIS's own blog (https://marketplace.btisinc.com/norbies-news/what-an-agent-portal-should-do-in-2026-2/, vendor) says NorbieLink aims at "Transparent servicing status" and status "easy to understand without a phone call". It does not say status is sent by email.
- **Practical consequence:** the only reliable source of the real emails is the office's own mailbox. Ask the office for 3 to 5 real BTIS emails per step (redacted) before designing the email-tracking parser.

### 2.3 Portal terms and NorbieLink status (portal automation was dropped today; facts kept for the record)
- NorbieLink: "BTIS's upcoming agent portal" (https://marketplace.btisinc.com/norbieLink/, vendor). Page says "scheduled to launch in Q1" (year not shown on the page as read); the legacy portal stays available with a toggle. A July 2026 BTIS post still calls it upcoming. Current live status: not confirmed.
- Terms on automation or browser extensions: the page links a Terms & Conditions document; its contents were not readable in this research. Not found.

## 3. Office mailbox

### 3.1 Gmail API
- Scopes (https://developers.google.com/workspace/gmail/api/auth/scopes): `gmail.readonly` is **Restricted** ("View your email messages and settings."); `gmail.metadata` is **Restricted** ("View your email message metadata such as labels and headers, but not the email body."); `gmail.compose` is **Restricted**; `gmail.send` is **Sensitive**. No read-only scope that includes bodies is below Restricted.
- **Internal app avoids verification:** https://developers.google.com/identity/protocols/oauth2/production-readiness/overview says of internal apps "Verification is not required."
- **Security assessment:** https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification: apps that can access restricted data "from or through a third-party server" must pass an assessment by an independent Google-approved assessor, recurring annually. The same page lists internal use as an exception: "the app is used only by people in your Google Workspace or Cloud Identity organization," the project "must be owned by the organization," and the consent screen set to Internal; "your app might need approval from an organization administrator."
- **Important caveat (inference, not a quoted Google statement):** our Agency Desk would be one app run by us and serving the agency's Workspace. Whether Google treats a vendor-owned project as "internal" depends on the project being owned by the agency's organization. The page says the project must be owned by the organization. A project we own and connect to many agencies would be External and need verification plus the paid assessment. Ask Google or confirm with the office's admin before relying on this.
- **Limit to one mailbox:** an OAuth consent grants the app access to the mailbox of the user who consents (delegated). Domain-wide delegation "can also be configured to bypass user consent for specific scopes" (same overview) and is a wider grant. A direct Google quote that a user-consented token is limited to that one user: not found in the pages read; this is how OAuth user consent is generally described, so confirm in the Google admin docs.
- **Admin steps:** Google Workspace admins can block any OAuth app (internal or external) per the FAQ summary (https://support.google.com/cloud/answer/13463817). Exact click-path for the office admin to allow one app: not researched; not found.

### 3.2 Microsoft Graph `Mail.Read` (single tenant)
- By default application `Mail.Read` reaches all mailboxes: "Application Mail.Read ... Allows the app to read email in all mailboxes without a signed-in user." (https://learn.microsoft.com/exchange/permissions-exo/application-rbac)
- **Limiting to specific mailboxes:** "RBAC for Applications in Exchange Online allows admins to grant permissions to an application ... paired with a scope of access (resource scope) to specify which mailboxes an app can access." It "replaces Application Access Policies." Scopes: Exchange management scopes or Entra administrative units. The legacy Application Access Policy works on a mail-enabled security group (https://learn.microsoft.com/en-us/exchange/permissions-exo/application-access-policies).
- **Who does it:** "You need to be a member of the Organization Management role group" and "In Microsoft Entra ID, you need the Exchange Administrator role." Steps: create a service principal pointer, pick the application role, create the role assignment, test with `Test-ServicePrincipalAuthorization` (same RBAC page).
- **Gotcha:** if the app also has Mail.Read consented in Entra, "the union ... results in no effective resource scoping"; the Entra grant must be removed. Permission changes can take 30 minutes to 2 hours to apply. Autodiscover does not work with these roles.
- The page notes the feature as new ("Feedback on this feature ... exoapprbacpreview@microsoft.com"); GA status not stated on the page read. A Microsoft Q&A user claimed management scopes do not apply to Graph app-only access, contradicting the doc (community post, unverified).
- The alternative with delegated `Mail.Read` (user signs in; admin consent for a single tenant): not researched in this pass; not found here.

## 4. Questions to ask

**Vertafore (800-444-4813, OrangePartnerProgram@vertafore.com)**
1. Can an independent agency (not a vendor) get API access to its own QQCatalyst data, and what does "Enterprise API access" require?
2. How does a software vendor (us) become an API partner: steps, agreement, cost, timeline, and whether the Orange Partner listing is optional?
3. Is the sandbox fee still "nominal annual", and what is the amount? Can the sandbox be seeded with fake clients?
4. Which endpoint creates a new customer or prospect? Is there a leads or renewals query?
5. Is the 60 requests per minute per endpoint per tenant limit current? Is there a daily cap?
6. Can the app request fields without SSN/FEIN, or are tax IDs always returned?
7. What is the current OAuth flow (token lifetime, refresh), and is an IP allow list still required?
8. What is NetVU's role for QQCatalyst data?

**BTIS (877.649.6682)**
1. What emails does BTIS send for each stage (submission received, quote ready, referral, bind, documents needed, endorsement, renewal)? Can we get samples, sender addresses, and the fields in each?
2. Do emails carry a stable submission or policy number we can match on? Are the quote and policy documents attached or behind a login?
3. Are there per-user or per-agency notification settings, and a shared inbox option?
4. Is there an agency data download or feed (IVANS Download or other) beyond IVANS Markets?
5. Is NorbieLink live, and will its notification emails change the legacy portal's?

**Office / Google or Microsoft admin**
1. Is the mailbox Google Workspace or Microsoft 365 (Q4)?
2. Google: can the agency own the Google Cloud project and set the consent screen to Internal? Who will approve the app?
3. Microsoft: who holds Exchange Administrator and Organization Management, and can they run the RBAC scoping for one mailbox?

## 5. Recommendations (one paragraph each)

**QQCatalyst.** Connect through Vertafore's partner API with OAuth2: we register as an API partner (email the Orange Partner team), the agency then grants our app access to its own Catalyst account. Read customers, policies and tasks; write notes, tasks and file uploads (all documented, and Sonant and Azuqua do the same). Treat customer creation and renewals as unconfirmed until Vertafore answers. Budget 60 calls per minute per endpoint per agency in the design. Needs Michael: the partner registration, agreement terms, sandbox fee (spending), and the office's consent. Do not build until the partner path and cost are known.

**BTIS.** Track by email only, as decided. No public API, feed or download found, and the real emails are not documented, so the parser cannot be designed from public sources. Get 3 to 5 real emails per step from the office (redacted) and ask BTIS the questions above. Nothing is written back to BTIS. Needs the office (sample emails, and a forwarding rule or the mailbox grant) and Michael (call BTIS).

**Office mailbox.** Read-only mail: for Microsoft 365, application `Mail.Read` limited to one mailbox with Exchange RBAC for Applications (or delegated sign-in), set by the office's Exchange admin; for Google, `gmail.readonly` is Restricted, so only an Internal app owned by the agency's own organization avoids verification and the annual assessment; a vendor-owned multi-agency app would need both. Ask the office which provider they use (Q4) first. Drafts and sends need `gmail.compose` or `gmail.send` or Graph `Mail.ReadWrite`/`Mail.Send`, and only on a person's click. Needs the office admin and Michael.

## Unknown after this pass
- Real cost and agreement for QQCatalyst production access; whether an agency can self-serve.
- Whether QQCatalyst has a documented create-customer endpoint and a renewals query.
- Any list of BTIS emails and their contents; any BTIS data feed or IVANS Download.
- BTIS portal terms on automation (not needed now) and NorbieLink's live date.
- Whether a vendor-owned Google project can ever count as Internal for a customer's domain (the docs say the project must be owned by the organization).
- Exact admin click-paths for allowing the app in Google Workspace; Graph delegated-permission details.
