// What the Office Desk home shows for the tax desk (AD-034): status only. One line per client with documents waiting
// for a check, and one per client still missing documents. Never a value read from a form, never who issued it (only
// owner and preparer may see that), never a document's contents: a client label, a form type, a count, a day. The same
// lines for every role. Pure; the page posts them to the home page when it is shown inside its frame.
import type { MissingRow, TodayRow } from "./types.ts";
import { OFFICE_TZ } from "./copy.ts";

export interface SummaryItem {
  who: string;
  what: string;
  when: string;
  /** Days of slack: negative when late, 0 due today. The home sorts every desk's items by it. */
  slack: number;
  tone: "info" | "warn" | "follow_up";
}

/** A document that still needs someone at the desk before it can go to CrossLink. */
const WAITING = new Set(["uploaded", "reading", "needs_check", "manual"]);

const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: OFFICE_TZ, year: "numeric", month: "2-digit", day: "2-digit" });
/** The office's calendar day (YYYY-MM-DD) of an instant, or null for a bad time. */
export function officeYmd(iso: string): string | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : fmt.format(d);
}

const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
const addDays = (day: string, n: number) => new Date(noon(day) + n * 86400000).toISOString().slice(0, 10);
const weekend = (day: string) => { const w = new Date(noon(day)).getUTCDay(); return w === 0 || w === 6; };
function businessDayOf(day: string): string { let d = day; while (weekend(d)) d = addDays(d, 1); return d; }
/** Business days from `from` to `to`: positive when `to` is later, negative when it has passed. */
function businessDaysBetween(from: string, to: string): number {
  if (from === to) return 0;
  const sign = to > from ? 1 : -1;
  const [a, b] = sign > 0 ? [from, to] : [to, from];
  let n = 0;
  for (let d = addDays(a, 1); d <= b; d = addDays(d, 1)) if (!weekend(d)) n++;
  return sign * n;
}
const calendarDaysBetween = (from: string, to: string) => Math.round((noon(to) - noon(from)) / 86400000);

/** The filing deadline the missing documents count down to: April 15, moved to the next weekday, on or after today. */
export function filingDeadline(today: string): string {
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    const d = businessDayOf(`${y}-04-15`);
    if (d >= today) return d;
  }
  return businessDayOf(`${year + 1}-04-15`);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayWord = (day: string, today: string) => (day === today ? "today" : day === addDays(today, -1) ? "yesterday"
  : `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`);

/**
 * The tax desk's lines for the home brief, as of `now`:
 *  - "Documents to check": due the business day the oldest waiting document came in;
 *  - "Missing: <form types>": counts down to the filing deadline; an upload link that was sent and never opened is a
 *    follow-up.
 */
export function deskSummary(rows: readonly TodayRow[], missing: readonly MissingRow[], now: string): SummaryItem[] {
  const today = officeYmd(now);
  if (!today) return [];
  const out: SummaryItem[] = [];

  const waiting = new Map<string, { who: string; days: string[] }>();
  for (const r of rows) {
    if (!WAITING.has(r.view.status)) continue;
    const day = officeYmd(r.view.createdAt) ?? today;
    const w = waiting.get(r.client.id) ?? { who: r.client.label, days: [] };
    w.days.push(day);
    waiting.set(r.client.id, w);
  }
  for (const { who, days } of waiting.values()) {
    const oldest = days.sort()[0]!;
    const n = days.length;
    out.push({
      who, what: "Documents to check",
      when: `${n} document${n === 1 ? "" : "s"}, ${n === 1 ? "came in" : "the oldest came in"} ${dayWord(oldest, today)}`,
      slack: businessDaysBetween(today, businessDayOf(oldest)), tone: "info",
    });
  }

  const deadline = filingDeadline(today);
  for (const m of missing) {
    const forms = [...new Set(m.missing.map((x) => x.expected.trim()).filter(Boolean))];
    if (!forms.length && !m.linkUnused) continue;
    const shown = forms.length > 3 ? `${forms.slice(0, 3).join(", ")} and ${forms.length - 3} more` : forms.join(", ");
    const sent = m.link ? officeYmd(m.link.sentAt) : null;
    out.push({
      who: m.client.label,
      what: forms.length ? `Missing: ${shown}` : "Upload link not opened",
      when: m.linkUnused && sent ? `Upload link sent ${dayWord(sent, today)}, not opened yet`
        : m.link ? "Upload link in use" : "No upload link sent",
      slack: calendarDaysBetween(today, deadline),
      tone: m.linkUnused ? "warn" : "follow_up",
    });
  }
  return out;
}
