# CrossLink research (AD-013)

Researched 2026-11-28. Facts only; "not found" means not found in the sources listed. Labels: **[vendor]** = CrossLink marketing page; **[manual]** = 2025 CrossLink Manual (287 pages); **[tutorials]** = 2025 tutorials PDF (71 pages); **[wiki]** = CrossLink Tax Tech Support Center.

Sources opened:
- Manual: https://www.crosslinktax.com/wp-content/uploads/2025/01/2025_CrossLink_Manual.pdf (page numbers below are the printed page numbers)
- Tutorials: https://www.crosslinktax.com/wp-content/uploads/2024/12/2025_CrossLink_Tutorials.pdf (printed page numbers; file name guessed from the folder, it exists and is a PDF)
- TaxPass job aid: https://crosslinktax.com/wp-content/uploads/2025/01/2025_CrossLink_TaxPass_Mobile_Site_Job_Aid.pdf
- Zapier page: https://www.crosslinktax.com/zapier/ · AI page: https://www.crosslinktax.com/ai/
- Wiki W-2: https://crosslinktax.atlassian.net/wiki/spaces/TTSC/pages/1845395506 · Wiki SSA-1099: https://crosslinktax.atlassian.net/wiki/spaces/TTSC/pages/1947893809/SSA-1099+Social+Security+Benefit+Statement

Not opened: the directory listing of `/uploads/2024/12/` (HTTP 403), so other PDFs in that folder were not seen.

## 1. API, developer or partner program, import format

- **Not found.** No developer docs, SDK, partner program or documented import file (XML/CSV) turned up in the manual, tutorials, job aid, or the pages above.
- Manual "what is new" lists only: Tax Vision Assist, Zapier, document archive image conversion (manual p. 11). Quote: "Tax Vision Assist ... importing taxpayer identification and income information".
- **Tax Vision Assist** is a built-in feature: a "VISION ASSIST – ID" button on the Client Data screen "to upload the taxpayers identification and or their associated W2's to import the data into the tax return" (manual p. 125, step 26). It is CrossLink's own reader, not an import interface for outside tools.
- **Barcode scan:** scanning a W-2 barcode adds the form "with all of the information entered" (manual p. 110, step 2; p. 126). This only works for documents that carry a barcode; the manual does not say a file can be fed in this way.
- **QuickBooks import** exists for business returns (manual Appendix 6, p. 253; table of contents). Not for client W-2/1099.
- **What "Data Import" on the NAEA page refers to:** not checked (the NAEA page was not opened in this run). Not found; unknown.
- Earlier finding in PLAN.md (a third-party tool, SmartWiz, fills CrossLink Online with a Chrome extension) was not re-checked here.

## 2. Zapier app

- CrossLink's page says only: Triggers "Receives data from the Zap"; Actions "Sends data to the Zap." No trigger/action names, fields or direction detail [vendor] https://www.crosslinktax.com/zapier/. Page title is "Join Our Zapier Interest Group".
- Manual p. 11: "customers are provided the flexibility to integrate tax return data into their choice of over 7,000 different types of software" [manual]. This suggests data flows out of CrossLink, but the manual does not say which events or fields. Inference only.
- A web search found no CrossLink app page on zapier.com. **Not found:** trigger names, action names, fields.

## 3. TaxPass

- Clients can: "Start the tax return remotely", "Scan IDs to populate address information", "Take pictures of important documents", "Submit the data to your CrossLink software", capture signatures, track refund status [job aid, 2023 edition].
- Import: Desktop "TaxPass Retrieval" on the Work In Progress Summary; Online "Import Mobile Returns". "Any pictures and attachments submitted from TaxPassApp.com will be stored in the tax return Document Archive." [job aid]
- **Languages offered to clients: not found** in the job aid. (The manual has a "PREFERRED LANGUAGE" field on the Client Data screen, p. 125, step 23; this is a preparer-entered field, not a TaxPass setting.)
- **Agent Intelligence on TaxPass uploads: not found.** The AI page lists IDs, W-2, 1099-K, 1099-R, SSA-1099, file types PNG, JPG, PDF, "Support in over 12 languages" (not named) and does not mention TaxPass [vendor] https://www.crosslinktax.com/ai/.

## 4. Attaching files to the Document Archive

- Manual p. 141-142: the **IMPORT DOCUMENT** button on the return opens a Document Import window; you "Enter the FILE NAME or browse to locate the file", add a DESCRIPTION, pick a category (IDENTIFICATION, INCOME SOURCES, FORM W-2, FORM 1099, FORM 1098-T, OTHER ITEMS) and click OK. "Additional documents can be added ... in the same manners" [manual].
- Manual p. 11: images are converted to JPEG and imported "into the document archive as PDF".
- **One file at a time per dialog is what the text describes; no folder or batch import is described. Not found** (not stated either way). Office setup has "DO NOT TRANSFER DOCUMENT ARCHIVE" for transfers between computers (manual ~p. 31 setup list; not relevant to batch import).

## 5. Data entry order per form (Desktop and Online)

General rules, manual p. 126-128: Add Form button opens "All Forms and Schedules"; "Enter all external source forms first, such as W-2s and 1099s"; you can type the form number in the box and press Enter; "Use the Enter or Tab keys on the keyboard to move between fields"; darker areas are autofilled; calculated fields overridden show in red.

**Honest coverage statement:** the manual and tutorials give no field list per form. They show screen pictures (not text-extractable) and one worked W-2 example. Only the forms below have text. All other launch forms: **not found** in the manual, tutorials, or the wiki pages reached.

| Form | Sources say | Source |
|---|---|---|
| **W-2** | Add Form, press Enter on FRM W-2 (default highlighted). Taxpayer info comes from Client Data. Cursor starts at **b. Employer's Identification Number**; then employer name (second line), Address, Zip (the city/state follow from zip; the example shows only name line 2, address, zip); then cursor moves to **Wages** (box 1); SS Wages, SS Tax, Medicare Wages, Medicare Tax are **calculated automatically** and can be overridden; cursor then goes to **Box 2 Fed Tax Withheld**. Example values: EIN 90-2334567, wages 52239, box 2 7825. | [tutorials] printed pp. 6-8 |
| **W-2 (wiki)** | Order: employer EIN, name, address; boxes 1-2; box 7 and box 12 codes; then confirm calculated boxes 3-6 (if zero, mark the X boxes); boxes 15-20 state abbreviation, state employer ID, state wages, withholding, locality. "For multiple states, add each state on separate lines within the same W-2 entry." | [wiki W-2](https://crosslinktax.atlassian.net/wiki/spaces/TTSC/pages/1845395506) (read via fetch summary; not word for word) |
| **Non-box fields for W-2** | "Employer's Name (second line)", "Address", "Zip" as separate fields; manual p. 11 adds an Employer/Payer database (Setup, p. ~60-62 "Once an Employer (W-2 filer) or Payer (1099 filer)..." at manual line near p. 52). Spouse vs taxpayer occurrence: not stated for W-2; stated for SSA-1099 (below). | tutorials p. 7-8; manual |
| **1099-NEC** | Must be linked to Schedule C or F from box 1 with "Link to". Field order: not found. | search snippet of https://crosslinktax.atlassian.net/wiki/x/8YAUbg (page itself did not load; unverified) |
| **1099-MISC** | A wiki page exists; contents not read. | search snippet of https://crosslinktax.atlassian.net/wiki/x/MYoUbg (unverified) |
| **1099-K** | Link to Sch C, E or F from box 1a ("Link to"). | search snippet of https://crosslinktax.atlassian.net/wiki/x/XQIUbg (unverified) |
| **1099-R** | Entered in a tutorial from a picture of a filled form (tutorials printed p. 39); no text list of fields. | [tutorials] |
| **1099-INT, -DIV, -G, 1098, 1098-T, 1098-E** | **Not found** (no wiki page appeared in searches; manual and tutorials give no field lists). 1098-C appears in a tutorial (printed p. 55-ish, "fill out the 1098-C form as shown below", picture only). | searches; [tutorials] |
| **SSA-1099** | Add Form, search "SSA1099", open FRM SSA-1099. Enter "boxes 3-8" then the **Medicare premiums** deducted (from the box 3 description) in the bottom left corner of the form and link to Schedule A. Must be in the taxpayer's own name and SSN. For joint returns choose taxpayer or spouse occurrence. | [wiki SSA-1099](https://crosslinktax.atlassian.net/wiki/spaces/TTSC/pages/1947893809/SSA-1099+Social+Security+Benefit+Statement) |
| **1095-A** | Entered on the **ACA Questionnaire - Marketplace and Premium Tax Credit** (form "ACA Prem TC"), opened from a verify error. Part 1: X on question A. Part 2 "Form 1095-A": X for question 2, then **fields A, B, C** (totals; the tutorial uses 500 each). Shared policy: Part 4. | [tutorials] printed p. 56 (step Five); [wiki shared policy](https://crosslinktax.atlassian.net/wiki/spaces/TTSC/pages/2567208962/Shared+Policy+Allocation+1095-A) (snippet) |
| **1098-T** | Only as a scan category ("FORM 1098-T") for the Document Archive, manual p. 141. Entry fields: not found. | [manual] |

## 6. Field identifiers and keyboard navigation

- Keyboard: Enter or Tab moves field to field; Delete or Backspace clears; SSN may be typed without dashes (manual p. 110-112, 126-127). Enter after each value in tutorials.
- Form numbers can be typed into the Add Form box to add a form (manual p. 126), for example "SSA1099" (wiki), FRM W-2, FRM 1099-R.
- Bottom of screen shows a description of the highlighted field, a CHOICES button (codes), WORKSHEETS and FORM LINKS (manual p. 127-128). Gives a hint of per-field help text.
- Short field codes (a code per field like in other tax software): **not found.** F1 opens help on the current topic (tutorials p. 40).
- Tutorials note the cursor jumps automatically (for example from employer address to Wages), so a fill helper must not assume Tab count; it should rely on the field labels and verify by screen.

## 7. Questions for CrossLink support (800-345-4337, support@CrossLinkTax.com)

1. Is there any API, partner program or import file for client, W-2, 1099 data into a return (Desktop or Online)? What does "Data Import" refer to on the NAEA page?
2. What are the Zapier triggers, actions and fields, and does any action write into a return?
3. Can documents be added to the Document Archive from a folder or in a batch (Desktop and Online)?
4. Can you send a field-by-field entry order (and any non-box fields) for 1099-NEC, -INT, -DIV, -MISC, -R, -G, -K, 1098, 1098-T, 1098-E and 1095-A?
5. Is there a W-2/1099 import by barcode from a file or a typed code, or only from a scanner?
6. Does Agent Intelligence / Tax Vision Assist work on TaxPass uploads, and which languages does TaxPass offer clients?
7. Is a field-level automation (keyboard macros, field codes) allowed under the license terms?
