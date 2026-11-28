// AD-020: the core desk helpers give every golden answer of the legacy desk pages (tests/golden/desk.golden.json),
// except the ids in tests/golden/deliberate-differences.json, which get their new answer instead.
// Case ids are <helper>-<n>: the n-th case of that helper in the golden file, from 1, three digits.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DESK_HELPERS, decode, legacyDeskPage, legacyDeskPages, outcome, type DeskHelper, type DeskPage } from "../../../tests/golden/harness.ts";
import * as desk from "../src/desk/index.ts";
import type { RenewalCase, TriageResult, TriageVerdict } from "../src/desk/index.ts";

const text = (rel: string) => readFileSync(new URL(`../../../${rel}`, import.meta.url), "utf8");
type Fn = (...args: unknown[]) => unknown;

interface DeskCase { id: string; helper: DeskHelper; args: unknown[]; want: unknown }
interface DeskDiff { id: string; helper: DeskHelper; args: unknown[]; old: unknown; new: unknown; reason: string }

const file = JSON.parse(text("tests/golden/desk.golden.json")) as {
  count: number;
  constants: { HOLIDAYS: Record<string, string[]>; RESHOP_BPS: Record<string, number> };
  helpers: Record<DeskHelper, { pages: DeskPage[] }>;
  cases: Array<{ helper: DeskHelper; args: unknown[]; out?: unknown; outByPage?: Record<string, unknown> }>;
};
const deliberate = (JSON.parse(text("tests/golden/deliberate-differences.json")) as { desk: DeskDiff[] }).desk;
const changed = new Map(deliberate.map((d) => [d.id, d]));

const seen = new Map<DeskHelper, number>();
const cases: DeskCase[] = file.cases.map((c) => {
  const n = (seen.get(c.helper) ?? 0) + 1;
  seen.set(c.helper, n);
  // every page copy gives the same answer (legacy.test.ts checks this), so one answer per case
  const want = "out" in c ? c.out : Object.values(c.outByPage ?? {})[0];
  return { id: `${c.helper}-${String(n).padStart(3, "0")}`, helper: c.helper, args: c.args, want };
});

// ------------------------------------------------------------------ the legacy renewals page's triage headlines
const pctAbs = (bps: number) => `${(Math.abs(bps) / 100).toFixed(1)}%`;
const HEADLINE: Record<TriageVerdict, (bps: number | null) => string> = {
  new_business: () => "New business. There is no expiring policy to compare against.",
  non_renewed: () => "Non-renewed. It has to be re-shopped.",
  no_offer: () => "No renewal offer on file yet.",
  reshop: (b) => `The renewal offer is up ${pctAbs(b ?? 0)}. That is over the office's 10% line, so re-shop it.`,
  renew: (b) => `The renewal offer is up ${pctAbs(b ?? 0)}. That is under the office's 10% line, so renewing as offered saves the re-shop.`,
  same_or_lower: () => "The renewal offer is the same or lower than this year.",
};
/** Core triage with the verdict turned back into the legacy page's headline, for comparing with the golden file. */
const legacyShapedTriage = (c: unknown) => {
  const { verdict, ...rest }: TriageResult = desk.triage(c as RenewalCase);
  return { ...rest, headline: HEADLINE[verdict](rest.offerBps) };
};
const port = (name: DeskHelper): Fn => (name === "triage" ? legacyShapedTriage : (desk[name] as Fn));

describe("desk helpers against the golden file", () => {
  it("covers all 1892 cases; every deliberate difference names a real case and still holds its old answer", () => {
    expect(cases.length).toBe(1892);
    expect(file.count).toBe(1892);
    const byId = new Map(cases.map((c) => [c.id, c]));
    for (const d of deliberate) {
      const c = byId.get(d.id);
      expect(c, d.id).toBeDefined();
      expect(c?.helper).toBe(d.helper);
      expect(c?.args, d.id).toEqual(d.args);
      expect(c?.want, d.id).toEqual(d.old);
      expect(d.new, d.id).not.toEqual(d.old);
      expect(d.reason.length, d.id).toBeGreaterThan(20);
    }
  });

  it.each(DESK_HELPERS.map((h) => [h]))("%s: every case matches the golden answer, or its deliberate new answer", (name) => {
    for (const c of cases.filter((x) => x.helper === name)) {
      const args = decode(c.args) as unknown[];
      const diff = changed.get(c.id);
      if (diff) expect(outcome(desk[name] as Fn, args), `${c.id} ${diff.reason}`).toEqual(diff.new);
      else expect(outcome(port(name), args), `${c.id} ${name}(${JSON.stringify(c.args)})`).toEqual(c.want);
    }
  });

  it.each(DESK_HELPERS.map((h) => [h]))("%s: matches every live legacy page copy run through the harness", (name) => {
    for (const page of file.helpers[name].pages) {
      const legacy = legacyDeskPages[page][name] as Fn;
      for (const c of cases.filter((x) => x.helper === name && !changed.has(x.id))) {
        const args = decode(c.args) as unknown[];
        expect(outcome(port(name), args), `${page} ${c.id}`).toEqual(outcome(legacy, decode(c.args) as unknown[]));
      }
    }
  });

  it("matched counts: everything but the listed ids", () => {
    const fails = cases.filter((c) => !changed.has(c.id)).filter((c) => {
      try {
        expect(outcome(port(c.helper), decode(c.args) as unknown[])).toEqual(c.want);
        return false;
      } catch {
        return true;
      }
    });
    expect(fails.map((c) => c.id)).toEqual([]);
    expect(cases.length - changed.size).toBe(1830);
  });

  it("holidays and the re-shop line are the legacy pages' data", () => {
    for (const page of ["renewals", "service"] as const) {
      expect([...desk.DEFAULT_HOLIDAYS]).toEqual(file.constants.HOLIDAYS[page]);
      expect([...desk.DEFAULT_HOLIDAYS]).toEqual(legacyDeskPage(page).holidays);
    }
    expect(desk.RESHOP_BPS).toBe(file.constants.RESHOP_BPS.renewals);
  });
});
