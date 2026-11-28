// Who is still missing documents: this season's checklist compared with last season's. Pure.
import type { ChecklistItem } from "@agency/core/contracts";

export interface Expected {
  expected: string;
  from: string | null;
}

const IN = new Set<ChecklistItem["status"]>(["received", "checked", "handed_off", "not_needed"]);
const norm = (s: string | null) => (s ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const same = (a: Expected, b: Expected) => norm(a.expected) === norm(b.expected) && norm(a.from) === norm(b.from);

/**
 * What is still to come: every item of last season's checklist this season has not received (or marked not needed),
 * then this season's own expected and requested items. Last season's items come first, in their order.
 */
export function stillMissing(thisSeason: readonly ChecklistItem[], lastSeason: readonly Expected[]): (Expected & { lastSeason: boolean })[] {
  const out: (Expected & { lastSeason: boolean })[] = [];
  for (const prior of lastSeason) {
    const now = thisSeason.find((c) => same(c, prior));
    if (!now || !IN.has(now.status)) out.push({ expected: prior.expected, from: prior.from, lastSeason: true });
  }
  for (const c of thisSeason) {
    if (IN.has(c.status) || lastSeason.some((p) => same(p, c))) continue;
    out.push({ expected: c.expected, from: c.from, lastSeason: false });
  }
  return out;
}
