import { describe, expect, it } from "vitest";

describe("package exports", () => {
  it("quote and desk load through their subpaths", async () => {
    const quote = await import("@agency/core/quote");
    const desk = await import("@agency/core/desk");
    expect(typeof quote.estimateQuote).toBe("function");
    expect(typeof desk.businessDaysBetween).toBe("function");
  });
});
