// The email the office mailbox receives for one quote request (AD-031). In English for the office, with the client's
// language noted. Plain text only. Prices are the server's own ballparks, never the browser's, and never an offer.
import type { QuoteIntake } from "@agency/core/contracts";
import { formatCents } from "@agency/core";
import { COPY } from "../quote/copy.ts";
import { QUESTIONS } from "../quote/questions.ts";
import type { MailMessage } from "./mailer.ts";
import type { Estimate } from "./store.ts";

const BEST: Record<QuoteIntake["contact"]["best"], string> = { am: "Morning", pm: "Afternoon", text: "Text me" };
const PERIOD: Record<Estimate["period"], string> = { month: "a month", year: "a year", event: "for the event" };

const phone = (d: string) => (/^\d{10}$/.test(d) ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d);
/** One line of user text: no line breaks, so nothing typed can start a new line in the email. */
const oneLine = (s: string) => s.replace(/[\r\n\t\u2028\u2029]+/g, " ").trim();

/** The answers as "Label: value" lines, in the calculator's order, with English labels. */
export function answerLines(answers: QuoteIntake["answers"]): string[] {
  const a = answers as unknown as Record<string, string | number>;
  return QUESTIONS[answers.line].map((q) => {
    if (q.t === "zip") return `ZIP: ${a.zip}`;
    const v = String(a[q.k]);
    return `${q.label[0]}: ${q.t === "num" ? v : (q.o[v]?.[0] ?? v)}`;
  });
}

export function quoteEmail(opts: { to: string; officeName: string; intake: QuoteIntake; estimates: Estimate[] }): MailMessage {
  const { intake: q, estimates } = opts;
  const line = COPY.en.lines[q.answers.line][0];
  const name = oneLine(q.contact.name);
  const spanish = q.language === "es";
  const text = [
    q.source === "phone" ? `Quote request taken by phone at the desk for ${opts.officeName}.` : `New quote request from the website calculator for ${opts.officeName}.`,
    "",
    `Name: ${name}`,
    `Phone: ${phone(q.contact.phone)}`,
    ...(q.contact.email ? [`Email: ${q.contact.email}`] : []),
    `Best time: ${BEST[q.contact.best]}`,
    `Language: ${spanish ? "Spanish. Call back in Spanish." : "English"}`,
    "",
    `Line: ${line}`,
    ...answerLines(q.answers).map((l) => `  ${l}`),
    "",
    "Ballpark estimates (from the office's rate settings, computed on the server; not a quote or an offer):",
    ...estimates.map((e) => `  ${e.carrier}: ${formatCents(e.cents)} ${PERIOD[e.period]}${e.carrier === q.chosenCarrier ? " (their pick)" : ""}`),
    ...(q.notes ? ["", `Notes from the client: ${oneLine(q.notes)}`] : []),
    "",
    `Request id: ${q.requestId}`,
    "",
    "This email is the office's record of the request. Agency Desk keeps only the work list row and deletes its copy once this arrives.",
  ].join("\n");
  return {
    to: opts.to,
    subject: `Quote request: ${line}, ${name}${spanish ? " (Spanish)" : ""}`,
    text,
    ...(q.contact.email ? { replyTo: q.contact.email } : {}),
    idempotencyKey: `quote-request/${q.requestId}`,
  };
}
