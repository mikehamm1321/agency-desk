// Renewal premium triage (legacy renewals desk): this year vs. the offer vs. the quotes. Facts only; the re-shop
// line is the office's own rule. Language-independent: the page turns `verdict` and the basis points into words.
import { toCents } from "./money.ts";

/** Office rule: re-shop when the renewal offer is up more than this (1000 bps = 10.00%), compared exactly. */
export const RESHOP_BPS = 1000;

export interface TriageTask {
  type?: string;
  result?: string;
  carrier?: string;
  quote?: { total_cost?: unknown; premium?: unknown } | null;
  premiumCents?: number | null;
}

export interface RenewalCase {
  expiring?: { carrier?: string; total?: unknown } | null;
  offer?: { total?: unknown } | null;
  tasks: TriageTask[];
  isNew?: boolean;
  nonRenewed?: boolean;
  decision?: string | null;
}

export type TriageVerdict = "new_business" | "non_renewed" | "no_offer" | "reshop" | "renew" | "same_or_lower";
export type TriageTone = "note" | "block" | "warn" | "ok";

export interface TriageResult {
  exp: number | null;
  offer: number | null;
  /** change from this year to the offer, rounded to whole basis points (for display; the rule compares exactly) */
  offerBps: number | null;
  low: { carrier: string | undefined; cents: number } | null;
  lowBps: number | null;
  quotes: Array<{ carrier: string | undefined; cents: number }>;
  verdict: TriageVerdict;
  tone: TriageTone;
  needsDecision: boolean;
}

const quoteCents = (t: TriageTask): number | null => {
  const q = t.quote || {};
  return toCents(q.total_cost) ?? toCents(q.premium) ?? t.premiumCents ?? null;
};

/** Change from `from` to `to` in basis points, rounded half up in integer math; null when there is no base. */
export function pctBps(from: number | null, to: number): number | null {
  if (!from) return null;
  let n = BigInt(to - from) * 10000n, d = BigInt(from);
  if (d < 0n) [n, d] = [-n, -d];
  // floor((2n + d) / 2d): halves round up, as Math.round does
  const num = 2n * n + d, den = 2n * d;
  const q = num / den;
  return Number(num % den !== 0n && num < 0n ? q - 1n : q);
}

/** Whether the change from `from` to `to` is more than `limitBps` basis points, exactly (no rounding). */
export function upMoreThan(from: number, to: number, limitBps: number): boolean {
  const change = BigInt(to - from) * 10000n, limit = BigInt(limitBps) * BigInt(from);
  return from > 0 ? change > limit : change < limit;
}

export function triage(c: RenewalCase, reshopBps: number = RESHOP_BPS): TriageResult {
  const exp = c.expiring ? toCents(c.expiring.total) : null;
  const offer = c.offer ? toCents(c.offer.total) : null;
  const offerBps = exp !== null && offer !== null ? pctBps(exp, offer) : null;
  const quotes = c.tasks
    .filter((t) => t.type === "submission" && t.result === "quoted")
    .map((t) => ({ carrier: t.carrier, cents: quoteCents(t) }))
    .filter((q): q is { carrier: string | undefined; cents: number } => q.cents !== null);
  const low = quotes.length ? quotes.reduce((a, b) => (b.cents < a.cents ? b : a)) : null;
  const lowBps = low && exp !== null ? pctBps(exp, low.cents) : null;
  let verdict: TriageVerdict, tone: TriageTone;
  if (c.isNew) { verdict = "new_business"; tone = "note"; }
  else if (c.nonRenewed) { verdict = "non_renewed"; tone = "block"; }
  else if (offerBps === null || exp === null || offer === null) { verdict = "no_offer"; tone = "note"; }
  else if (upMoreThan(exp, offer, reshopBps)) { verdict = "reshop"; tone = "warn"; }
  else if (upMoreThan(exp, offer, 0)) { verdict = "renew"; tone = "ok"; }
  else { verdict = "same_or_lower"; tone = "ok"; }
  const needsDecision = !c.isNew && !c.nonRenewed && offerBps !== null && !c.decision;
  return { exp, offer, offerBps, low, lowBps, quotes, verdict, tone, needsDecision };
}
