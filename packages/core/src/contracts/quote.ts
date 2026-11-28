import { z } from "zod";
import { Language, Uuid, UsZip, UsPhone, Email, Cents, OfficeSlug } from "./common.ts";

// Lines and questions match the legacy calculator (legacy/quote/index.html, `TYPES` and `Q`) exactly, so the
// golden tests (AD-010) can feed the same answers to the old and new rating code.
export const QuoteLine = z.enum(["auto", "home", "renters", "life", "gl", "wc", "cauto", "event"]);
export type QuoteLine = z.infer<typeof QuoteLine>;

const Business = z.enum(["office", "retail", "food", "landscaping", "cleaning", "construction", "auto"]);
const Record = z.enum(["clean", "ticket", "accident", "dui"]);
const YesNo = z.enum(["no", "yes"]);
const int = (min: number, max: number) => z.number().int().min(min).max(max);

export const QuoteAnswers = z.discriminatedUnion("line", [
  z.object({ line: z.literal("auto"), zip: UsZip, cars: int(1, 6), age: z.enum(["16", "21", "25", "65"]), record: Record,
    cov: z.enum(["min", "mid", "full"]), miles: z.enum(["low", "mid", "high"]) }).strict(),
  z.object({ line: z.literal("home"), zip: UsZip, dwell: int(100, 2000).refine((n) => n % 25 === 0, "steps of 25"),
    hage: z.enum(["new", "mid", "old"]), ded: z.enum(["500", "1000", "2500"]), claims: z.enum(["0", "1", "2"]), brush: YesNo }).strict(),
  z.object({ line: z.literal("renters"), zip: UsZip, stuff: z.enum(["15", "20", "30", "50"]), liab: z.enum(["100", "300"]) }).strict(),
  z.object({ line: z.literal("life"), lage: int(18, 65), sex: z.enum(["m", "f"]), amt: z.enum(["250", "500", "750", "1000"]),
    term: z.enum(["10", "20", "30"]), smoke: YesNo }).strict(),
  z.object({ line: z.literal("gl"), zip: UsZip, biz: Business, rev: z.enum(["a", "b", "c", "d"]), emp: int(0, 50), bop: YesNo }).strict(),
  z.object({ line: z.literal("wc"), zip: UsZip, biz: Business, emp: int(1, 50),
    pay: int(20, 5000).refine((n) => n % 5 === 0, "steps of 5") }).strict(),
  z.object({ line: z.literal("cauto"), zip: UsZip, veh: z.enum(["car", "pickup", "box", "tow"]), n: int(1, 20),
    radius: z.enum(["local", "regional"]), record: Record }).strict(),
  z.object({ line: z.literal("event"), zip: UsZip, guests: z.enum(["a", "b", "c", "d"]), days: int(1, 5), alc: YesNo }).strict(),
]);
export type QuoteAnswers = z.infer<typeof QuoteAnswers>;

export const QuotePeriod = z.enum(["month", "year", "event"]);

/** One carrier's ballpark, computed on the server from the office's rate settings. Never an offer. */
export const CarrierEstimate = z.object({
  carrier: z.string().min(1).max(80),
  cents: Cents.nonnegative(),
  period: QuotePeriod,
});

export const BestTime = z.enum(["am", "pm", "text"]);

/**
 * What the public calculator (and phone mode in the desk) posts to /api/intake/quote.
 * The client sends answers only; the server recomputes every estimate (clients never compute authoritative prices).
 * `requestId` is made in the browser: posting the same id twice returns the first request, never a second one.
 */
export const QuoteIntake = z.object({
  requestId: Uuid,
  office: OfficeSlug,
  answers: QuoteAnswers,
  chosenCarrier: z.string().min(1).max(80).nullable(),
  contact: z.object({
    name: z.string().trim().min(1).max(100),
    phone: UsPhone,
    email: Email.optional(),
    best: BestTime,
  }).strict(),
  notes: z.string().max(1000).optional(),
  language: Language,
  source: z.enum(["website", "phone"]),
  /** Cloudflare Turnstile token; required when source is website, checked on the server. */
  turnstileToken: z.string().max(4096).optional(),
}).strict().refine((q) => q.source !== "website" || !!q.turnstileToken, { message: "turnstile token required", path: ["turnstileToken"] });
export type QuoteIntake = z.infer<typeof QuoteIntake>;

export const QuoteRequestStatus = z.enum(["new", "contacted", "working", "closed"]);

/** A stored quote request as the desk reads it. */
export const QuoteRequest = z.object({
  id: Uuid,
  office: OfficeSlug,
  answers: QuoteAnswers,
  estimates: z.array(CarrierEstimate).min(1),
  chosenCarrier: z.string().nullable(),
  contact: z.object({ name: z.string(), phone: z.string(), email: z.string().optional(), best: BestTime }),
  notes: z.string().optional(),
  language: Language,
  source: z.enum(["website", "phone"]),
  status: QuoteRequestStatus,
  createdAt: z.string(),
  createdBy: z.string().nullable(),
});
export type QuoteRequest = z.infer<typeof QuoteRequest>;
