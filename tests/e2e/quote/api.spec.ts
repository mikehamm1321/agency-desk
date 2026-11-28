import { expect, test } from "@playwright/test";
import { LINES, answersFor, expected } from "./helpers.ts";

const post = (request: import("@playwright/test").APIRequestContext, data: unknown) =>
  request.post("/api/quote/estimate", { data: Buffer.from(typeof data === "string" ? data : JSON.stringify(data)), headers: { "content-type": "application/json" } });

test.describe("POST /api/quote/estimate", () => {
  for (const line of LINES) {
    test(`${line}: returns exactly estimateQuote for the answers`, async ({ request }) => {
      const answers = answersFor(line);
      const res = await post(request, { office: "demo", answers });
      expect(res.status()).toBe(200);
      expect(res.headers()["cache-control"]).toContain("no-store");
      expect(await res.json()).toEqual({ estimate: JSON.parse(JSON.stringify(expected(answers))) });
    });
  }

  const bad: Array<[string, unknown]> = [
    ["a 4-digit ZIP", { office: "demo", answers: { ...answersFor("auto"), zip: "9507" } }],
    ["too many vehicles", { office: "demo", answers: { ...answersFor("auto"), cars: 7 } }],
    ["a fraction", { office: "demo", answers: { ...answersFor("auto"), cars: 1.5 } }],
    ["a number as text", { office: "demo", answers: { ...answersFor("auto"), cars: "2" } }],
    ["rebuild cost off the 25 step", { office: "demo", answers: { ...answersFor("home"), dwell: 410 } }],
    ["payroll off the 5 step", { office: "demo", answers: { ...answersFor("wc"), pay: 101 } }],
    ["an unknown option", { office: "demo", answers: { ...answersFor("gl"), biz: "casino" } }],
    ["an unknown line", { office: "demo", answers: { line: "boat", zip: "95076" } }],
    ["a missing answer", { office: "demo", answers: { line: "event", zip: "95076", guests: "a", days: 1 } }],
    ["an extra field", { office: "demo", answers: { ...answersFor("renters"), notes: "hello" } }],
    ["an extra top-level field", { office: "demo", answers: answersFor("renters"), price: 1 }],
    ["no office", { answers: answersFor("renters") }],
    ["a bad office slug", { office: "Demo!", answers: answersFor("renters") }],
    ["null", null],
  ];
  for (const [what, body] of bad) {
    test(`400 for ${what}`, async ({ request }) => {
      const res = await post(request, body);
      expect(res.status()).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_answers" });
    });
  }

  test("400 for a body that is not JSON", async ({ request }) => {
    const res = await post(request, "{not json");
    expect(res.status()).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_json" });
  });

  test("404 for an unknown office", async ({ request }) => {
    const res = await post(request, { office: "no-such-office", answers: answersFor("auto") });
    expect(res.status()).toBe(404);
    expect(await res.json()).toEqual({ error: "office_not_found" });
  });

  test("413 for an oversized body", async ({ request }) => {
    const res = await post(request, { office: "demo", answers: answersFor("auto"), pad: "x".repeat(5000) });
    expect(res.status()).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
  });

  test("only POST", async ({ request }) => {
    const res = await request.get("/api/quote/estimate");
    expect(res.status()).toBe(405);
  });
});
