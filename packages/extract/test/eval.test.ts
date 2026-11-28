// scripts/eval-extract.mjs and its scoring, on replay only. The live paths are tested only for refusing.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { budgetAllows, PRIOR_COST_PER_DOCUMENT, usageOf } from "../src/cost.ts";
import type { ExtractResult } from "../src/pipeline.ts";
import { scoreFile } from "../src/score.ts";
import { emptyUsage } from "../src/cost.ts";
import { partsOf, REPO_ROOT } from "./helpers.ts";

const evalScript = (args: string[], env: Record<string, string> = {}) =>
  spawnSync(process.execPath, [join(REPO_ROOT, "scripts/eval-extract.mjs"), ...args], { cwd: REPO_ROOT, encoding: "utf8", env: { ...process.env, ANTHROPIC_API_KEY: "", ...env } });

describe("eval-extract", () => {
  it("refuses --live without --max-usd, and without a key", () => {
    const a = evalScript(["--live", "--samples"]);
    expect(a.status).toBe(2);
    expect(a.stdout).toMatch(/--max-usd/);
    const b = evalScript(["--live", "--max-usd", "5", "--samples"]);
    expect(b.status).toBe(2);
    expect(b.stdout).toMatch(/ANTHROPIC_API_KEY/);
  });
  it("--replay runs end to end and prints the report", () => {
    const r = evalScript(["--replay", "--samples", "--only", "w2-050,ssa1099-019,1098-001"]);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toMatch(/fields \d+: match/);
    // w2-050 (PDF and 2 photos) and ssa1099-019 (PDF and 1 photo): each file is scored.
    expect(r.stdout).toMatch(/traps caught 5\/5/);
    expect(r.stdout.split("\n").length).toBeLessThanOrEqual(22);
  }, 30_000);
});

describe("scoring", () => {
  const parts = partsOf("w2-050");
  const values = parts[0]?.read;
  const doc = (over: Partial<ExtractResult["documents"][number]>) => ({
    pages: [1], formType: "W-2" as const, status: "needs_check" as const, values: values ?? null, flags: {}, failures: [], tinFields: [], ...over,
  });
  const result = (docs: ExtractResult["documents"], status: "read" | "manual" = "read"): ExtractResult => ({ status, classification: null, documents: docs, otherPages: [], usage: emptyUsage() });

  it("a trap caught by its check counts as caught; a wrong unflagged value is a silent error", () => {
    const wrong = { ...(values as NonNullable<typeof values>), boxes: { ...values?.boxes, box2: "1.00" } };
    const s = scoreFile(parts, result([doc({ values: wrong, flags: { box4: ["check_failed"] } })]), (p) => p);
    expect(s[0]?.trapCaught).toBe(true);
    const box2 = s[0]?.fields.find((f) => f.field === "box2");
    expect(box2).toMatchObject({ match: false, flagged: false, silent: true });
    expect(s[0]?.fields.filter((f) => f.silent)).toHaveLength(1);
  });
  it("manual documents are all flagged, none silent; a missing form is all silent", () => {
    const m = scoreFile(parts, result([doc({ status: "manual", values: null })], "manual"), (p) => p)[0];
    expect(m?.outcome).toBe("manual");
    expect(m?.fields.every((f) => f.flagged && !f.silent)).toBe(true);
    const x = scoreFile(parts, result([]), (p) => p)[0];
    expect(x?.outcome).toBe("missing");
    expect(x?.fields.every((f) => f.silent)).toBe(true);
  });
  it("a photo of another page scores nothing", () => {
    expect(scoreFile(parts, result([]), () => null)).toEqual([]);
  });
});

describe("cost", () => {
  it("prices usage at the model that served it, in 1e-7 USD", () => {
    expect(usageOf({ input_tokens: 1_000_000, output_tokens: 0 }, "claude-opus-5-5").cost).toBe(40_000_000); // $4
    expect(usageOf({ input_tokens: 0, output_tokens: 1_000_000 }, "claude-opus-5-5").cost).toBe(200_000_000); // $20
    expect(usageOf({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000_000 }, "claude-opus-5-5").cost).toBe(2_000_000);
  });
  it("the live budget stops before a document that could exceed it", () => {
    expect(budgetAllows(0, 0, PRIOR_COST_PER_DOCUMENT)).toBe(true);
    expect(budgetAllows(0, 0, PRIOR_COST_PER_DOCUMENT - 1)).toBe(false);
    // Mean 0.60 USD so far: the next one is assumed to cost 0.90 USD.
    expect(budgetAllows(6_000_000, 1, 15_000_000)).toBe(true);
    expect(budgetAllows(6_000_000, 1, 14_999_999)).toBe(false);
  });
});
