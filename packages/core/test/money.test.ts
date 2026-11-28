import { describe, expect, it } from "vitest";
import { parseMoneyToCents, formatCents } from "../src/money.ts";

describe("parseMoneyToCents", () => {
  it.each([
    ["52,340.18", 5234018], ["$1,200", 120000], ["1200.5", 120050], ["0.07", 7], ["1,234,567.89", 123456789],
    ["(35.00)", -3500], ["-12.30", -1230], ["$ 900.00", 90000], ["7", 700],
  ])("%s -> %i cents", (text, cents) => {
    expect(parseMoneyToCents(text)).toBe(cents);
  });

  it.each([[null], [undefined], [""], ["  "], ["-"], ["$"]])("blank %j -> null", (text) => {
    expect(parseMoneyToCents(text as string | null | undefined)).toBeNull();
  });

  it.each(["12.345", "1,23.00", "12,00", "1.2.3", "12a", "O.50", "1 000", "$$5"])("refuses ambiguous %s", (text) => {
    expect(() => parseMoneyToCents(text)).toThrow();
  });
});

describe("formatCents", () => {
  it("formats", () => {
    expect(formatCents(5234018)).toBe("$52,340.18");
    expect(formatCents(-3500)).toBe("-$35.00");
    expect(formatCents(7)).toBe("$0.07");
  });
  it("refuses non-integers", () => {
    expect(() => formatCents(1.5)).toThrow();
  });
});
