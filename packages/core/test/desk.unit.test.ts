// AD-020: the deliberate fixes to the legacy desk helpers, and the parts the golden grid does not reach.
import { describe, expect, it } from "vitest";
import {
  DEFAULT_HOLIDAYS, RESHOP_BPS, addBusinessDays, addDays, businessDaysBetween, commissionFromRate, daysBetween, findRule,
  formatBps, formatCents, pctBps, toBps, toCents, triage, upMoreThan, type RenewalCase,
} from "../src/desk/index.ts";

describe("toCents", () => {
  it("reads text as before", () => {
    expect(toCents("$1,234.56")).toBe(123456);
    expect(toCents("(450.00)")).toBe(-45000);
    expect(toCents("-$5")).toBe(-500);
    expect(toCents("1.234")).toBeNull();
    expect(toCents("abc")).toBeNull();
    expect(toCents("")).toBeNull();
  });

  it("refuses a double negative instead of reading (-5) as +5", () => {
    for (const s of ["(-5)", "($-5.00)", "--5", "-(5)", "-$-5"]) expect(() => toCents(s), s).toThrow(/double negative/);
  });

  it("reads a number from its decimal text and rounds half up exactly, never through float math", () => {
    expect(1.005 * 100).toBeLessThan(100.5); // why: the float is 100.49999...
    expect(toCents(1.005)).toBe(101);
    expect(toCents(1.255)).toBe(126);
    expect(toCents(2.675)).toBe(268);
    expect(toCents(-1.005)).toBe(-100); // half up, as Math.round does
    expect(toCents(0.1)).toBe(10);
    expect(toCents(450)).toBe(45000);
    expect(toCents(1e-7)).toBe(0);
    expect(toCents(123456789.125)).toBe(12345678913);
  });

  it("never returns negative zero", () => {
    for (const v of [-0, "-0", "-0.00", "(0)"]) expect(Object.is(toCents(v), 0), String(v)).toBe(true);
  });

  it("throws on amounts too large for exact cents, without repeating the input", () => {
    expect(() => toCents(1e15)).toThrow("amount out of range");
    expect(() => toCents("9007199254740993")).toThrow("amount out of range");
    expect(toCents("90071992547409.91")).toBe(Number.MAX_SAFE_INTEGER);
    expect(() => toCents("90071992547409.92")).toThrow();
  });
});

describe("formatCents and formatBps", () => {
  it("format integers as before", () => {
    expect(formatCents(123456)).toBe("$1,234.56");
    expect(formatCents(-5)).toBe("-$0.05");
    expect(formatCents(null)).toBe("—");
    expect(formatBps(1250)).toBe("12.5%");
    expect(formatBps(1505)).toBe("15.05%");
    expect(formatBps(1500)).toBe("15%");
    expect(formatBps(undefined)).toBe("—");
  });

  it("throw on anything that is not an integer", () => {
    for (const v of [5.5, -0.5, NaN, Infinity, "123"]) {
      expect(() => formatCents(v as number), String(v)).toThrow(TypeError);
      expect(() => formatBps(v as number), String(v)).toThrow(TypeError);
    }
  });

  it("print a negative rate with one sign", () => {
    expect(formatBps(-1)).toBe("-0.01%");
    expect(formatBps(-50)).toBe("-0.5%");
    expect(formatBps(-150)).toBe("-1.5%");
    expect(formatBps(-1000)).toBe("-10%");
  });

  it("toBps reads two decimals at most", () => {
    expect(toBps("12.55%")).toBe(1255);
    expect(toBps("12.555")).toBeNull();
    expect(toBps(15)).toBe(1500);
  });
});

describe("commissionFromRate", () => {
  it("rounds half up in exact integer math, even past float precision", () => {
    expect(commissionFromRate(100, 5000)).toBe(50);
    expect(commissionFromRate(1, 5000)).toBe(1);
    expect(commissionFromRate(1, 4999)).toBe(0);
    expect(commissionFromRate(100, -100)).toBe(-1);
    // 900719925474095 * 15000 does not fit a float exactly: float math gives ...142, the true half-up result is ...143
    expect(Math.floor((900719925474095 * 15000 + 5000) / 10000)).toBe(1351079888211142);
    expect(commissionFromRate(900719925474095, 15000)).toBe(1351079888211143);
  });

  it("is null when missing or negative and throws on non-integers", () => {
    expect(commissionFromRate(null, 1000)).toBeNull();
    expect(commissionFromRate(100, undefined)).toBeNull();
    expect(commissionFromRate(-1, 1000)).toBeNull();
    expect(() => commissionFromRate(0.5, 1000)).toThrow(TypeError);
    expect(() => commissionFromRate("100" as unknown as number, 1000)).toThrow(TypeError);
    expect(() => commissionFromRate(100, 12.5)).toThrow(TypeError);
  });
});

describe("dates", () => {
  it("count business days around weekends and the holidays", () => {
    expect(addBusinessDays("2026-11-25", 1)).toBe("2026-11-30");
    expect(businessDaysBetween("2026-11-25", "2026-11-30")).toBe(1);
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(daysBetween("2026-01-01", "2027-01-01")).toBe(365);
  });

  it("take the office's holidays as data", () => {
    expect(DEFAULT_HOLIDAYS).toContain("2026-11-26");
    expect(addBusinessDays("2026-11-25", 1, [])).toBe("2026-11-26");
    expect(addBusinessDays("2026-11-25", 1, new Set(["2026-11-26"]))).toBe("2026-11-27");
    expect(businessDaysBetween("2026-11-25", "2026-11-30", [])).toBe(3);
  });

  it("refuse an invalid later date instead of looping forever", () => {
    expect(() => businessDaysBetween("2026-01-01", "abc")).toThrow(RangeError);
    expect(() => businessDaysBetween("2026-01-01", "2026-1-5")).toThrow(RangeError);
    expect(() => businessDaysBetween("2026-01-01", "2026-02-30")).toThrow(RangeError);
  });

  it("refuse dates that are not real days, and fractional day counts", () => {
    for (const d of ["2026-02-30", "2026-13-01", "2026-00-10", "2026-1-5", "abc", "", "2026-11-25T00:00"]) {
      expect(() => addDays(d, 1), d).toThrow(RangeError);
      expect(() => daysBetween(d, "2026-01-01"), d).toThrow(RangeError);
      expect(() => addBusinessDays(d, 1), d).toThrow(RangeError);
    }
    expect(() => addBusinessDays("2026-11-25", 1.5)).toThrow(TypeError);
    expect(() => addDays("2026-11-25", 0.5)).toThrow(TypeError);
  });

  it("keep the legacy rule that a zero or negative count stays on the day", () => {
    expect(addBusinessDays("2026-11-28", 0)).toBe("2026-11-28");
    expect(addBusinessDays("2026-11-28", -1)).toBe("2026-11-28");
    expect(businessDaysBetween("2026-11-30", "2026-11-25")).toBe(0);
  });
});

describe("findRule", () => {
  it("never invents a rate: ambiguous and missing are reported", () => {
    const rules = [
      { id: 1, source: "Western", product: "Garage", rateBps: 1200 },
      { id: 2, source: "Western", product: "garage", rateBps: 1300 },
    ];
    expect(findRule(rules, { source: "Western", product: "Garage" })).toEqual({ rule: null, reason: "ambiguous", candidates: rules });
    expect(findRule(rules, { source: "Nobody", product: "Garage" })).toEqual({ rule: null, reason: "no_rule" });
  });
});

describe("triage: the re-shop rule compares exactly", () => {
  const c = (exp: string, offer: string): RenewalCase => ({ expiring: { total: exp }, offer: { total: offer }, tasks: [] });

  it("re-shops anything more than 10.00%, which rounding to whole bps used to hide", () => {
    expect(triage(c("$1,000.00", "$1,100.00")).verdict).toBe("renew");
    for (const offer of ["$1,100.01", "$1,100.04", "$1,100.05"]) {
      const t = triage(c("$1,000.00", offer));
      expect(t.verdict, offer).toBe("reshop");
      expect(t.tone).toBe("warn");
    }
    expect(triage(c("$1,000.00", "$1,100.04")).offerBps).toBe(1000); // display value still rounds
  });

  it("calls any rise 'up', and the same or less 'same_or_lower'", () => {
    expect(triage(c("$1,000.00", "$1,000.01")).verdict).toBe("renew");
    expect(triage(c("$1,000.00", "$1,000.00")).verdict).toBe("same_or_lower");
    expect(triage(c("$1,000.00", "$999.99")).verdict).toBe("same_or_lower");
    expect(Object.is(triage(c("$1,000.00", "$999.99")).offerBps, 0)).toBe(true);
  });

  it("takes the office's own line", () => {
    expect(RESHOP_BPS).toBe(1000);
    expect(triage(c("$1,000.00", "$1,050.00"), 400).verdict).toBe("reshop");
  });

  it("pctBps and upMoreThan work in exact integers", () => {
    expect(pctBps(100000, 110004)).toBe(1000);
    expect(pctBps(100000, 110005)).toBe(1001);
    expect(pctBps(200000, 199999)).toBe(0);
    expect(pctBps(0, 100)).toBeNull();
    expect(upMoreThan(100000, 110000, 1000)).toBe(false);
    expect(upMoreThan(100000, 110001, 1000)).toBe(true);
    expect(upMoreThan(-50000, 60000, 1000)).toBe(false);
    expect(upMoreThan(9007199254740991, 9007199254740991, 0)).toBe(false);
  });
});
