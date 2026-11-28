// The quote rating engine: answers + rate settings -> per-carrier ballparks in integer cents.
// Ported from the legacy calculator's price() and renderQuote() (legacy/quote/index.html), with exact fractions
// in place of float math. Language-independent: the page turns factors and ranges into words.
import type { z } from "zod";
import { QuoteAnswers, type CarrierEstimate, type QuoteLine } from "../contracts/quote.ts";
import { add, bps, cmp, div, frac, max, mul, roundToStep, sub, whole, type Rational } from "./rational.ts";
import { DEFAULT_RATE_SETTINGS, assertRateSettings, type RateSettings } from "./settings.ts";

/** What moves the price, per line, in the order the calculator lists them. The page holds the words for each key. */
export const QUOTE_FACTORS = {
  auto: ["driver_age_and_record", "full_coverage", "dui_sr22"],
  home: ["rebuild_cost", "brush_wildland", "higher_deductible"],
  renters: ["belongings_value", "liability"],
  life: ["age_and_tobacco", "term_length", "medical_exam"],
  gl: ["business_type", "revenue_and_employees", "bop"],
  wc: ["payroll_and_work_type", "minimum_premium", "required_with_employees"],
  cauto: ["vehicle_size", "radius_and_records"],
  event: ["guest_count", "alcohol"],
} as const satisfies Record<QuoteLine, readonly string[]>;
export type QuoteFactor = (typeof QUOTE_FACTORS)[QuoteLine][number];

/** The unrounded price before carrier factors: cents a year, or cents for the whole event. */
export type ExactPrice = { kind: "year"; cents: Rational } | { kind: "event"; cents: Rational; days: number };

export type QuoteCarrierEstimate = z.infer<typeof CarrierEstimate> & { lowest: boolean };

export interface QuoteEstimate {
  line: QuoteLine;
  /** "month" for yearly policies shown per month; "event" for a one-off event */
  period: "month" | "event";
  /** event lines only: the days the event price covers */
  days: number | null;
  /** one per carrier, in the settings' order, each rounded to settings.roundToCents */
  carriers: QuoteCarrierEstimate[];
  /** lowest and highest carrier factor applied to the price, per period (what the big range shows) */
  range: { lowCents: number; highCents: number };
  /** the same range a year; null for events */
  yearRange: { lowCents: number; highCents: number } | null;
  factors: readonly QuoteFactor[];
}

const one = whole(1);
const pick = <K extends string>(table: Record<K, number>, key: K, what: string): Rational => {
  const v = table[key];
  if (v === undefined) throw new Error(`no rate for ${what} ${key}`);
  return bps(v);
};
const cents = <K extends string>(table: Record<K, number>, key: K, what: string): Rational => {
  const v = table[key];
  if (v === undefined) throw new Error(`no rate for ${what} ${key}`);
  return whole(v);
};

/** The exact price for these answers, before carrier factors and rounding. */
export function priceExact(input: QuoteAnswers, settings: RateSettings = DEFAULT_RATE_SETTINGS): ExactPrice {
  const a = QuoteAnswers.parse(input);
  assertRateSettings(settings);
  const year = (c: Rational): ExactPrice => ({ kind: "year", cents: c });
  switch (a.line) {
    case "auto": {
      const R = settings.auto;
      const vehicles = add(one, mul(bps(R.extraVehicleBps), whole(a.cars - 1)));
      const y = mul(cents(R.baseYearCents, a.cov, "coverage"), pick(R.ageBps, a.age, "age"), pick(R.recordBps, a.record, "record"),
        pick(R.milesBps, a.miles, "miles"), vehicles);
      return year(a.record === "dui" ? add(y, whole(R.sr22FeeYearCents)) : y);
    }
    case "home": {
      const R = settings.home;
      return year(mul(frac(a.dwell, 100), whole(R.perHundredThousandYearCents), pick(R.deductibleBps, a.ded, "deductible"),
        pick(R.homeAgeBps, a.hage, "home age"), pick(R.claimsBps, a.claims, "claims"), a.brush === "yes" ? bps(R.brushBps) : one));
    }
    case "renters": {
      const R = settings.renters;
      const tens = frac(Number(a.stuff) - R.baseBelongingsThousands, 10);
      let m = add(whole(R.baseMonthCents), mul(tens, whole(R.perTenThousandMonthCents)));
      if (a.liab === "300") m = add(m, whole(R.liability300MonthCents));
      return year(mul(max(m, whole(R.minMonthCents)), whole(12)));
    }
    case "life": {
      const R = settings.life;
      const table = R.monthCentsByAge;
      const first = table[0], last = table[table.length - 1];
      if (!first || !last) throw new Error("no life table");
      const lo = table.filter((r) => r.age <= a.lage).pop() ?? first;
      const hi = table.find((r) => r.age >= a.lage) ?? last;
      const base = lo.age === hi.age ? whole(lo.cents)
        : add(whole(lo.cents), mul(whole(hi.cents - lo.cents), frac(a.lage - lo.age, hi.age - lo.age)));
      const amount = frac(Number(a.amt), R.tableAmountThousands);
      const scale = cmp(amount, one) <= 0 ? mul(amount, bps(R.upToTableBps)) : add(one, mul(sub(amount, one), bps(R.aboveTableBps)));
      const mo = mul(base, scale, pick(R.termBps, a.term, "term"), a.smoke === "yes" ? bps(R.smokerBps) : one, a.sex === "f" ? bps(R.femaleBps) : one);
      return year(mul(max(mo, whole(R.minMonthCents)), whole(12)));
    }
    case "gl": {
      const R = settings.gl;
      const staff = add(one, mul(bps(R.perEmployeeBps), whole(a.emp)));
      const mo = mul(cents(R.baseMonthCents, a.biz, "business"), pick(R.revenueBps, a.rev, "revenue"), staff, a.bop === "yes" ? bps(R.bopBps) : one);
      return year(mul(mo, whole(12)));
    }
    case "wc": {
      const R = settings.wc;
      // payroll is in thousands of dollars: each thousand is ten $100 units
      const y = mul(whole(a.pay * 10), cents(R.perHundredPayrollCents, a.biz, "business"));
      return year(max(y, whole(R.minYearCents)));
    }
    case "cauto": {
      const R = settings.cauto;
      return year(mul(cents(R.perVehicleYearCents, a.veh, "vehicle"), whole(a.n), pick(R.radiusBps, a.radius, "radius"), pick(R.recordBps, a.record, "record")));
    }
    case "event": {
      const R = settings.event;
      const base = add(cents(R.guestsCents, a.guests, "guests"), a.alc === "yes" ? whole(R.liquorCents) : whole(0));
      const days = add(one, mul(bps(R.extraDayBps), whole(a.days - 1)));
      return { kind: "event", cents: mul(base, days), days: a.days };
    }
  }
}

/**
 * Per-carrier ballparks for these answers, in integer cents rounded to settings.roundToCents (the demo: $5).
 * Yearly lines are shown per month (the year price divided by 12, then each carrier's factor, then rounded).
 * A sample estimate, never an offer: the server recomputes it for every request.
 */
export function estimateQuote(answers: QuoteAnswers, settings: RateSettings = DEFAULT_RATE_SETTINGS): QuoteEstimate {
  const price = priceExact(answers, settings);
  const event = price.kind === "event";
  const perPeriod = event ? price.cents : div(price.cents, whole(12));
  const step = settings.roundToCents;
  const at = (amount: Rational, factorBps: number) => roundToStep(mul(amount, bps(factorBps)), step);
  const period = event ? "event" : "month";
  const amounts = settings.carriers.map((c) => at(perPeriod, c.factorBps));
  const lowest = amounts.indexOf(Math.min(...amounts));
  const carriers = settings.carriers.map((c, i) => ({ carrier: c.carrier, cents: amounts[i] as number, period, lowest: i === lowest } as const));
  const factors = settings.carriers.map((c) => c.factorBps);
  const lowF = Math.min(...factors), highF = Math.max(...factors);
  return {
    line: answers.line,
    period,
    days: price.kind === "event" ? price.days : null,
    carriers,
    range: { lowCents: at(perPeriod, lowF), highCents: at(perPeriod, highF) },
    yearRange: event ? null : { lowCents: at(price.cents, lowF), highCents: at(price.cents, highF) },
    factors: QUOTE_FACTORS[answers.line],
  };
}
