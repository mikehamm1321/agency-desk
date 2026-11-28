# Quoting APIs the agency could use (AD-016)

Researched 2026-11-28 by a read-only researcher (web search and page fetches, no calls to any API). Facts only. "Not found" means it was not in the pages read, not that it is false. Anything marked VENDOR is a vendor's own marketing claim. Anything marked THIRD-PARTY comes from a directory, review or competitor, not the vendor. Search-summary text was cross-checked against the fetched page where a fetch succeeded; where only a search summary exists it is marked (search only). Nothing here is legal advice.

## 0. Plain summary

- **Personal lines (auto, home, renters):** the only embeddable API found is Zywave's Personal Lines Quoting API (TurboRater data). It is documented in outline only, with no price, no sandbox and no California statement found. EZLynx and Vertafore PL Rating have no public developer docs (partner-gated or unknown). Applied Rater's license says no third-party access without written agreement.
- **Small commercial (GL, WC, BOP, commercial auto):** the best-documented are CoverForce (aggregator, free sandbox, key on signup), Coterie (carrier, quote-and-bind API, docs public), Thimble (carrier/MGA, partner API) and Great American (carrier, credentials after onboarding). Pie has a workers' comp partner API (California is a Pie market). Tarmika and Semsee are agent-side tools, not embeddable APIs.
- **Life, event:** event insurance is a Thimble product (listed on its site). No life-insurance quoting API was in the starting list or researched.
- **Appointments:** where stated, the aggregators that return bindable quotes need the agency's own carrier appointments (Tarmika says so explicitly). For most others it is "not found".
- **No source found** says a carrier quote may be shown on a public site, or may not be stored. Terms of use were not public for almost every vendor. This must be asked.

## 1. Table

Columns: lines; API type; documented / partner only; test environment; how access is granted; published cost; California; contractor appetite; links. "NF" = not found.

### Aggregators and raters

| Platform | Lines | API type | Documented? | Test env | Access | Cost | California | Contractors | Sources |
|---|---|---|---|---|---|---|---|---|---|
| CoverForce | Commercial: BOP, WC, GL, cyber (named for its Document AI) | REST; quote, bind, policy management (VENDOR) | Developer page public; endpoint detail NF | "free sandbox environment available on signup" | API keys "issued when you sign up for sandbox access"; "Get Access" goes to pricing plans | Plans exist; prices NF | Page does not mention it; eligibility is checked "by state", states not listed | NF; has "real-time carrier eligibility by policy type, state, and NAICS" | [developers](https://www.coverforce.com/developers), [commercial-api](https://www.coverforce.com/commercial-api) |
| Semsee | Small commercial, "specialty lines" (not listed) | THIRD-PARTY lists Quotes, Submissions, Carriers, Webhooks APIs; same source says no public developer API, partner integrations only | No official docs found | NF | Plans: Essential $0, Professional "$50 /user/ monthly", Enterprise contact sales. API not mentioned on pricing page | See access | "Availability varies by state and line"; California NF | NF | [pricing](https://semsee.com/pricing), [apis.io profile (third-party)](https://apis.io/providers/semsee/), [API Evangelist (third-party)](https://apis.apievangelist.com/store/semsee-webhooks-api/) |
| Tarmika (Applied Systems) | Commercial only: BOP, WC, cyber, GL (also "Package" per Applied brochure) | Agent-facing comparative rater ("Bridge"); no public API found | No | NF | Agency monthly license (THIRD-PARTY, 2019 CEO interview); agency must be appointed | NF | NF | NF | [help center](https://help.tarmika.com/knowledge/quoting-faqs) (fetch returned 404 on a later attempt; text seen in search only), [Applied brochure](https://int11.appliedsystems.com/globalassets/all-documents/resources/brochures-data-sheets/tarmika-product-brochure_en-us.pdf) |
| Bold Penguin | BOP, GL, WC, commercial auto (THIRD-PARTY, a competitor's blog) | VENDOR says "API-first"; Terminal (agent UI) plus exchange; Developer Portal announced | Portal exists ([announcement](https://www.boldpenguin.com/news/introducing-our-developer-portal)); contents not read | NF | NF | NF | NF | NF | [products](https://boldpenguin.com/products), [QuoteSweep comparison (competitor)](https://www.quotesweep.com/blog/bold-penguin-alternative) |
| Appulate | Commercial: GL, commercial auto (via partners) | Submission platform; carrier side lists "Direct submission to your systems via API" | No API docs found | NF | NF | NF | NF | NF | [for carriers](https://appulate.com/for-carriers), [for agents](https://appulate.com/for-agents) |
| IVANS (Applied) | All (policy download; "IVANS Real-Time" for quote and policy transactions, ACORD XML and AL3) | Carrier-agency data exchange, not a quote aggregator | Not public | NF | Through agency management system and carriers | NF | NF | NF | [insurer connectivity](https://www1.appliedsystems.com/en-us/solutions/for-agents/insurer-connectivity), [brochure](https://prep.appliedsystems.com/globalassets/all-documents/resources/brochures-data-sheets/ivans-digital-distribution-and-servicing-agents_en-us.pdf) (search summaries; brochure not fetched) |
| Zywave Personal Lines Quoting API (TurboRater) | Home, flood, auto | Embeds comparative rater data; has a bind step per page text ("shop, compare, and bind online 24/7") | Endpoints documented in a public UI: contract per line and state, POST rate request, GET rate results, GET prior carriers. Auth, sandbox, required fields, state list NOT on that page | Not mentioned | "White Glove API Onboarding Experience", "Book a demo" | NF | "available in all 50 states" (VENDOR); California not named | n/a (personal lines) | [product page](https://www.zywave.com/personal-lines/sales-cloud/personal-lines-quoting-api/), [API docs UI](https://plq-doc-ui.zywave.com/), [info sheet PDF](https://www.zywave.com/wp-content/uploads/sites/2/2023/11/InfoSheet_PersonalLinesQuotingAPI.pdf) (PDF could not be read as text) |
| EZLynx | Personal and commercial raters | THIRD-PARTY: "partner and enterprise-gated (contact sales, OAuth 2.0)"; no public docs | No | NF | Partner or sales | NF | NF | NF | [EZLynx API page](https://www.ezlynx.com/insurance-api.html), [apis.io (third-party)](https://apis.io/providers/ezlynx/), [Supergood (third-party)](https://supergood.ai/docs/ezlynx-api) |
| PL Rating (Vertafore) | Personal lines | VENDOR says "open API architecture"; native bridge to QQCatalyst (quotes exported as customers or prospects) | No public API docs found | NF | Likely partner enrollment (not verified) | NF | NF | n/a | [2026 datasheet](https://www.vertafore.com/sites/default/files/documents/PLRating-DataSheet-2026.pdf), [QQCatalyst and PL Rating sheet](https://www.vertafore.com/sites/default/files/documents/QQCatalyst%20and%20PL%20Rating%20data%20sheet.pdf), [Canopy Connect integration (third-party)](https://usecanopy.com/integrations/pl-rating) |
| Applied Rater / Epic Quotes | Personal lines | In-agency rater, not an embeddable API | No | NF | Applied license | NF | NF | n/a | [license agreement](https://www1.appliedsystems.com/en-us/applied-rater-license-agreement) |

### Carriers and MGAs

| Carrier | Lines | API type | Documented? | Test env | Access | Cost | California | Contractors | Sources |
|---|---|---|---|---|---|---|---|---|---|
| Coterie | BOP, GL, professional liability | REST; bindable quotes (`POST /v1/commercial/quotes`), applications, policies (bind), documents, webhooks | Yes, public OpenAPI and docs | Yes: `api-sandbox.coterieinsurance.com` | Agent login or API keys; partner terms NF. Binding example takes an agency ID | NF | "admitted BOP and GL products in all 50 states" (VENDOR) | "certain contractors" among BOP-eligible; no class detail; eligibility by 6-digit NAICS | [docs](https://docs.coterieinsurance.com/), [agent guide](https://coterieinsurance.com/blog/quote-bind-small-business-insurance-in-all-50-states-agent-guide), [quotes API listing (third-party)](https://apis.io/apis/coterie/coterie-quotes-api/) |
| Thimble | GL, professional, E&O, BOP, property, WC, cyber, inland marine, commercial auto, event, surety (12 products) | Partner API, "a few lines of code" | Docs at thimble.com/docs (not read) | NF | `/partner-signup`; approval process not described | NF | Has a "California General Liability" page; API support in California not stated | Trade pages exist (carpentry, roofing); classes NF | [API page](https://www.thimble.com/api), [launch release](https://www.prnewswire.com/news-releases/thimble-launches-partner-api-to-automatically-quote-small-business-insurance-on-any-platform-301090771.html) |
| Great American | BOP, WC, GL | Commercial API; Chubb-style "instant" quoting from "your website or app" (VENDOR) | Credentials from the team after onboarding | NF | "our team will provide access credentials" | NF | BOP "nationwide except Alaska, Florida, Hawaii, and Maryland"; WC not in monopolistic states; California not excluded | Lists contractors; appetite guide PDF not read | [commercial API](https://www.greatamericaninsurancegroup.com/about-us/business-operations/division/alternative-distribution/commercial-api) |
| Pie Insurance | Workers' comp | REST partner API: "accessing Pie's appetite checker, getting a price indication, or retrieving a bindable quote" | Docs said to be at agencies.pieinsurance.com/api (not fetched); API terms URL returned 404 | NF | For "partners"; approval terms NF | NF | California page: agents can quote and bind in California (VENDOR); API coverage of California NF | NF | [launch](https://www.pieinsurance.com/resource-center/press/pie-launches-partner-api), [California](https://www.pieinsurance.com/workers-comp/california) |
| NEXT (ERGO NEXT) | Small commercial | "NEXT Connect" embedded program; THIRD-PARTY says gated partner API, no public docs | No | NF | Partner program | THIRD-PARTY: "bilateral pricing" | NF | NF | [NEXT Connect](https://nextinsurance.com/become-a-partner), [Supergood (third-party)](https://supergood.ai/api-report-card/next-insurance) |
| Chubb | Small business | "Chubb Marketplace" agent portal; no API found | n/a | NF | Agents | NF | NF | NF | [Marketplace](https://chubb.com/us-en/agents-brokers/campaigns/marketplace-better-faster-smarter.html) |
| Pathpoint | Non-admitted small commercial | Agent quoting tool; no API found | n/a | NF | Agents | NF | NF | NF | [site](https://pathpoint.com/) |
| Hanover | Micro-small commercial | Only historic: first U.S. carrier on CoverWallet's platform (2018). No current API found | n/a | NF | NF | NF | NF | NF | [Insurance Journal 2018](https://www.insurancejournal.com/news/national/2018/06/27/493386.htm) |
| Hiscox | Professional, BOP | Search found no agent or quote API | NF | NF | NF | NF | NF | NF | (search only; nothing found) |
| biBERK | Small business | Search found no API | NF | NF | NF | NF | NF | NF | (search only; nothing found) |

## 2. Appointments, and aggregators with carriers the agency is not appointed with

- **Tarmika** (strongest source): "Agents/agencies must be directly appointed by the carriers they wish to access on the platform. The carriers on Tarmika validate each user's appointment credentials (producer codes, usernames, passwords, etc.)". Market access codes may work if the market access provider partnered with Tarmika. What happens when a non-appointed agent tries to quote: not found. Source: [help center](https://help.tarmika.com/knowledge/quoting-faqs) (seen in search results; the page returned 404 when fetched later, so re-check).
- **Semsee:** the pricing page says Essential includes "Access to Semsee appointed carriers" and Professional adds the ability to quote direct appointed carriers. So there appear to be two paths: Semsee's own appointments, and the agency's. Details NF. Source: [pricing](https://semsee.com/pricing).
- **CoverForce:** no appointment requirement stated on the pages read. A testimonial on its site says a brokerage "appointed in a matter of days" with CoverForce's support, which suggests appointments are part of its onboarding (VENDOR testimonial, not a rule). Source: [commercial-api](https://www.coverforce.com/commercial-api).
- **Coterie, Thimble, Great American, Pie, NEXT:** appointment requirement not stated on the pages read. Coterie says only "licensed agents".
- **Zywave, EZLynx, PL Rating:** not found. Personal-lines raters normally need the agency's carrier logins or producer codes, but no source in this research states it, so treat as unknown.
- **Bold Penguin, Appulate:** not found.

## 3. What data they need, and display or storage terms

**The calculator's questions** (from `packages/core/src/contracts/quote.ts`): auto: zip, number of cars (1 to 6), age band (16, 21, 25, 65), driving record, coverage level, miles band. Home: zip, dwelling size in steps of 25, home age band, deductible, claims (0 to 2), brush yes/no. Renters: zip, belongings, liability. Life: age, sex, amount, term, smoker. GL: zip, business type (7), revenue band, employees, package yes/no. WC: zip, business type, employees, payroll. Commercial auto: zip, vehicle type, count, radius, record. Event: zip, guests band, days, alcohol.

**What each API asks for:** only partial information was found.
- Zywave: "Retrieves the API contracts for a Line of Business and State" (the required fields depend on line and state and are fetched from a contract endpoint). The field list itself is not on the page read.
- Coterie: a `POST /commercial/quotes` plus a `GET .../underwriting-questions` endpoint. Eligibility "depends on the 6-digit NAICS code". Required fields not read.
- Thimble: "Users just need to provide their job, ZIP code, and coverage limit and will see a quote instantly" (VENDOR, from a search summary).
- CoverForce: appetite check by "policy type, state, and NAICS".
- Everyone else: NF.
- **Inference, not a sourced fact:** the calculator uses bands (age 16/21/25/65, miles low/mid/high). A rating API for personal auto would normally want exact driver and vehicle details; the Zywave contract endpoint is the way to confirm. For small commercial, NAICS or class code is wanted where the calculator has 7 business types, so a mapping table would be needed. Ask each vendor for a field list before design.

**Showing results without storing them:** no source read states terms on caching, retention or display of quotes on a public site. Zywave's page: not addressed; Coterie's pages: not addressed; Great American: says the integration "maintains your brand's visual identity" but gives no rules; CoverForce: "The text doesn't address this". Pie's API terms page returned 404. This is "not found" for every vendor and has to be asked.

## 4. Regulatory note (California; sources only, not legal advice)

- Insurance Code section 702: a person who advertises on the Internet is deemed to be transacting insurance in California if they "[provide] an insurance premium quote specifically to a California resident" (subdivision (c)(1), seen in the [statute text](https://california.public.law/codes/ca_ins_code_section_702); the surrounding wording was summarized, not quoted in full). Section 1726 has a similar trigger: [section 1726](https://california.public.law/codes/ca_ins_code_section_1726).
- License numbers: the Department of Insurance bulletin says the number must appear on premium quotes and print advertisements, "at least the same size as any address, phone or fax number" ([Bulletin 96-08](https://www.insurance.ca.gov/0250-insurers/0300-insurers/0200-bulletins/bulletin-notices-commiss-opinion/bulletin-96-08.cfm)). That bulletin does not mention internet or electronic media. Whether a web estimate counts as a "premium quote" under section 1725.5: not found. The section 1725.5 text itself was not fetched.
- Also not found: any California Department of Insurance rule on how a quote-comparison page must be labelled, or on estimates shown before an agent reviews them. The calculator today shows "ballparks, never an offer"; whether that changes the analysis is a question for the agency's counsel or compliance contact.

## 5. Recommendation

1. **Small commercial (GL, WC, BOP, commercial auto):** start with **CoverForce** as the aggregator to evaluate (free sandbox, keys on signup, appetite check by state and NAICS) and, in parallel, **Coterie** (public docs and sandbox; BOP and GL, claims 50 states) and **Pie** (WC, California market). All of this is VENDOR claim until tested. None has a published price. Contractor appetite: not found in any API doc.
2. **Personal lines:** ask **Zywave** (TurboRater data) first, since it is the only embeddable personal-lines API found. Ask the office which rater they use now; if it is EZLynx or PL Rating (the same family as QQCatalyst), ask that vendor about API access before spending on Zywave. Applied Rater is not an option under its license wording.
3. **Not worth pursuing now:** Tarmika, Semsee (agent tools, no public API); Hanover, Chubb, Pathpoint, Hiscox, biBERK (no API found).
4. **Life and event:** life NF; event is a Thimble product line.

**Questions for every vendor (Michael asks):**
- Can an independent agency embed live quotes on its public website, with no login by the consumer? Under what terms?
- May we show a quote without saving it? Any rule on how long it may be held, and on required disclaimers?
- Is California available for each line, and for contractors (GL, WC, commercial auto)? Which classes are declined?
- Does the agency need its own appointment with each carrier? What happens for a carrier the agency is not appointed with?
- Test environment and keys; full list of required fields per line (to check against the calculator's bands); expected response time.
- Price: setup, monthly, per quote, commission or markup rules.
- Is the quote bindable, or an indication?

**What the office must tell us:** which carriers they are appointed with in California by line (personal auto, home, renters, life, GL, WC, commercial auto, event), which rater they use today (TurboRater, EZLynx, PL Rating, Applied Rater, none), their agency management system and any aggregator already paid for (Tarmika, Semsee, Bold Penguin, Appulate), producer or license numbers, and which carriers they would not want shown publicly.

## 6. Still unknown

Price for every vendor except Semsee's seat plans; sandbox availability for Zywave, Semsee, Pie, Thimble and Great American; California availability by line for each API; all caching and display terms; contractor class appetite; exact required fields; how non-appointed carriers are handled by every aggregator except Tarmika; Zywave's carrier list for California. The Pie API terms, Zywave info sheet PDF and Zywave buyers guide PDF could not be read as text and should be checked by hand.
