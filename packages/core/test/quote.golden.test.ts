// AD-020: the core quote engine gives every golden answer of the legacy calculator (tests/golden/quote.golden.json),
// except the ids in tests/golden/deliberate-differences.json, which get their new answer instead.
// Core returns cents and factor keys; the page owns the words, so this test holds the legacy text to rebuild the view.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { goldenView } from "../../../tests/golden/build.ts";
import { legacyQuote, type Lang } from "../../../tests/golden/harness.ts";
import type { QuoteAnswers, QuoteLine } from "../src/contracts/quote.ts";
import { QUOTE_FACTORS, estimateQuote, priceExact, type QuoteEstimate, type QuoteFactor } from "../src/quote/index.ts";

const text = (rel: string) => readFileSync(new URL(`../../../${rel}`, import.meta.url), "utf8");

interface GoldenOut {
  raw: { yearly?: number; event?: number; days?: number };
  [k: string]: unknown;
}
interface QuoteCase { id: string; lang: Lang; answers: QuoteAnswers; out: GoldenOut }
interface QuoteDiff { id: string; old: Record<string, unknown>; new: Record<string, unknown>; reason: string }

const golden = JSON.parse(text("tests/golden/quote.golden.json")) as { count: number; cases: QuoteCase[] };
const deliberate = (JSON.parse(text("tests/golden/deliberate-differences.json")) as { quote: QuoteDiff[] }).quote;
const changed = new Map(deliberate.map((d) => [d.id, d]));

// ------------------------------------------------------------------ the legacy page's words (legacy/quote/index.html, T)
const TYPE: Record<Lang, Record<QuoteLine, string>> = {
  en: { auto: "Auto", home: "Home", renters: "Renters", life: "Life", gl: "General liability", wc: "Workers' comp", cauto: "Commercial auto", event: "Special event" },
  es: { auto: "Auto", home: "Casa", renters: "Inquilinos", life: "Vida", gl: "Responsabilidad general", wc: "Compensación laboral", cauto: "Auto comercial", event: "Evento especial" },
};
const WHY: Record<Lang, Record<QuoteFactor, string>> = {
  en: {
    driver_age_and_record: "Youngest driver's age and the driving record move it the most", full_coverage: "Full coverage adds collision and comprehensive",
    dui_sr22: "A DUI needs an SR-22 filing, which raises the price", rebuild_cost: "Cost to rebuild, not the market price, sets the base",
    brush_wildland: "Homes near brush or wildland cost more in California", higher_deductible: "A higher deductible lowers the price",
    belongings_value: "Mostly how much your things are worth", liability: "Liability covers someone hurt in your home",
    age_and_tobacco: "Age and tobacco matter most", term_length: "Longer terms cost more each month", medical_exam: "A medical exam can change the final price",
    business_type: "Type of work sets the base: contractors pay more than offices", revenue_and_employees: "Revenue and employees raise it",
    bop: "A BOP adds your building and equipment", payroll_and_work_type: "Payroll and the type of work set the price",
    minimum_premium: "There is a minimum yearly premium", required_with_employees: "Required in California with even one employee",
    vehicle_size: "Vehicle size matters most", radius_and_records: "Longer routes and driver records raise it",
    guest_count: "The number of guests sets the base", alcohol: "Serving alcohol adds liquor liability",
  },
  es: {
    driver_age_and_record: "La edad del conductor más joven y el historial pesan más", full_coverage: "Cobertura completa agrega choque y daños",
    dui_sr22: "Un DUI requiere SR-22, lo que sube el precio", rebuild_cost: "El costo de reconstruir, no el valor de mercado, fija la base",
    brush_wildland: "En California, cerca de maleza cuesta más", higher_deductible: "Un deducible más alto baja el precio",
    belongings_value: "Sobre todo cuánto valen sus cosas", liability: "La responsabilidad cubre si alguien se lastima en su casa",
    age_and_tobacco: "La edad y el tabaco pesan más", term_length: "Plazos más largos cuestan más al mes", medical_exam: "Un examen médico puede cambiar el precio final",
    business_type: "El tipo de trabajo fija la base: contratistas pagan más que oficinas", revenue_and_employees: "Ingresos y empleados lo suben",
    bop: "Un BOP agrega su local y equipo", payroll_and_work_type: "La nómina y el tipo de trabajo fijan el precio",
    minimum_premium: "Hay una prima anual mínima", required_with_employees: "Obligatorio en California con un solo empleado",
    vehicle_size: "El tamaño del vehículo pesa más", radius_and_records: "Rutas más largas e historiales lo suben",
    guest_count: "El número de invitados fija la base", alcohol: "Servir alcohol agrega responsabilidad por licor",
  },
};
const WORDS = {
  en: { est: "Sample estimate · ", month: "a month", year: "a year", event: (d: number) => (d > 1 ? `for ${d} days` : "for one day") },
  es: { est: "Estimado de muestra · ", month: "al mes", year: "al año", event: (d: number) => (d > 1 ? `por ${d} días` : "por un día") },
};

/** Whole dollars from cents on the $5 grid, and the demo's "$1,234" text. */
const dollars = (cents: number) => {
  expect(cents % 100).toBe(0);
  return cents / 100;
};
const money = (cents: number) => `$${dollars(cents).toLocaleString("en-US")}`;

/** The legacy result's shape (goldenView without raw), built from the core estimate and the page's words. */
function view(e: QuoteEstimate, lang: Lang): Record<string, unknown> {
  const w = WORDS[lang];
  const unit = e.period === "event" ? w.event(e.days ?? 1) : w.month;
  const yr = e.yearRange;
  return {
    label: w.est + TYPE[lang][e.line],
    period: e.period,
    days: e.days,
    unit,
    big: `${money(e.range.lowCents)} – ${money(e.range.highCents)}`,
    sub: yr ? `${unit} · ${money(yr.lowCents)} – ${money(yr.highCents)} ${w.year}` : unit,
    range: { low: dollars(e.range.lowCents), high: dollars(e.range.highCents) },
    yearRange: yr ? { low: dollars(yr.lowCents), high: dollars(yr.highCents) } : null,
    why: e.factors.map((f) => WHY[lang][f]),
    carriers: e.carriers.map((c) => ({ carrier: c.carrier, dollars: dollars(c.cents), cents: c.cents, period: c.period, lowest: c.lowest })),
  };
}

/** The unrounded price in dollars, for comparing with the demo's float `raw` only. */
function rawDollars(a: QuoteAnswers): GoldenOut["raw"] {
  const p = priceExact(a);
  const v = Number(p.cents.n) / Number(p.cents.d) / 100;
  return p.kind === "event" ? { event: v, days: p.days } : { yearly: v };
}

function expectRaw(got: GoldenOut["raw"], want: GoldenOut["raw"], id: string) {
  expect(Object.keys(got).sort(), id).toEqual(Object.keys(want).sort());
  for (const k of Object.keys(want) as Array<keyof GoldenOut["raw"]>) expect(Math.abs((got[k] ?? NaN) - (want[k] ?? NaN)), `${id} raw.${k}`).toBeLessThan(1e-6);
}

const lines = [...new Set(golden.cases.map((c) => c.answers.line))];

describe("estimateQuote against the golden file", () => {
  it("covers all 1024 cases, and every deliberate difference names a real case", () => {
    expect(golden.cases.length).toBe(1024);
    expect(golden.count).toBe(1024);
    const ids = new Set(golden.cases.map((c) => c.id));
    for (const d of deliberate) {
      expect(ids.has(d.id), d.id).toBe(true);
      expect(d.reason.length, d.id).toBeGreaterThan(20);
    }
  });

  it.each(lines)("%s: every case matches the golden answer, exactly in cents", (line) => {
    let matched = 0;
    for (const c of golden.cases.filter((x) => x.answers.line === line)) {
      const { raw, ...out } = c.out;
      const got = view(estimateQuote(c.answers), c.lang);
      expectRaw(rawDollars(c.answers), raw, c.id);
      const diff = changed.get(c.id);
      if (diff) {
        expect(out, `${c.id} golden still holds the old answer`).toMatchObject(diff.old);
        expect(got, `${c.id} gives the new answer`).toEqual({ ...out, ...diff.new });
        expect(got, `${c.id} differs from the old answer`).not.toEqual(out);
      } else {
        expect(got, c.id).toEqual(out);
        matched++;
      }
    }
    expect(matched).toBe(golden.cases.filter((x) => x.answers.line === line && !changed.has(x.id)).length);
  });

  it("matches the live legacy calculator run through the harness", () => {
    for (const c of golden.cases) {
      const { raw, ...live } = goldenView(legacyQuote(c.answers, c.lang)) as GoldenOut;
      expectRaw(rawDollars(c.answers), raw, c.id);
      const diff = changed.get(c.id);
      expect(view(estimateQuote(c.answers), c.lang), c.id).toEqual(diff ? { ...live, ...diff.new } : live);
    }
  });

  it("lists factors for every line", () => {
    for (const c of golden.cases) expect(estimateQuote(c.answers).factors, c.id).toBe(QUOTE_FACTORS[c.answers.line]);
  });
});
