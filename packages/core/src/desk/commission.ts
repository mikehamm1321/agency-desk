// Commission rule lookup (legacy agencybill/commission.js). Rules come from a table the owner approves.
// The tool never invents a rate: no matching rule means "ask the owner".

export interface CommissionRule {
  id: number | string;
  source: string;
  product: string;
  aliases?: string[];
  bondType?: string;
  rateBps: number;
  /** "YYYY-MM-DD", inclusive */
  effectiveFrom?: string;
  /** "YYYY-MM-DD", inclusive */
  effectiveTo?: string;
  note?: string;
  active?: boolean;
}

export interface RuleQuery {
  source: string;
  product?: string | null;
  bondType?: string | null;
  effectiveDate?: string | null;
}

export type RuleMatch<R extends CommissionRule = CommissionRule> =
  | { rule: R }
  | { rule: null; reason: "no_rule" }
  | { rule: null; reason: "ambiguous"; candidates: R[] };

/** Lowercase words with "&" as "and", punctuation and company words (inc, llc, co, insurance, services...) dropped. */
export function normalizeName(s: unknown): string {
  return String(s || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(inc|llc|co|corp|insurance|ins|services|svcs|group)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A rule for "Any" product matches everything from its source; otherwise the product or one of its aliases. */
export function productMatches(rule: Pick<CommissionRule, "product" | "aliases">, product: unknown): boolean {
  if (normalizeName(rule.product) === "any") return true;
  const p = normalizeName(product);
  if (!p) return false;
  return [rule.product, ...(rule.aliases || [])].map(normalizeName).includes(p);
}

/** No date means "in effect". Dates compare as YYYY-MM-DD text, both ends inclusive. */
export function inEffect(rule: Pick<CommissionRule, "effectiveFrom" | "effectiveTo">, date: string | null | undefined): boolean {
  if (!date) return true;
  if (rule.effectiveFrom && date < rule.effectiveFrom) return false;
  if (rule.effectiveTo && date > rule.effectiveTo) return false;
  return true;
}

const specificity = (r: CommissionRule) => (normalizeName(r.product) === "any" ? 0 : 4) + (r.bondType ? 2 : 0) + (r.effectiveFrom ? 1 : 0);

/** The one most specific active rule for this source and product, or why there is none. */
export function findRule<R extends CommissionRule>(rules: readonly R[], { source, product, bondType, effectiveDate }: RuleQuery): RuleMatch<R> {
  const src = normalizeName(source);
  const bond = normalizeName(bondType);
  const candidates = rules.filter(
    (r) =>
      r.active !== false &&
      normalizeName(r.source) === src &&
      productMatches(r, product) &&
      (!r.bondType || normalizeName(r.bondType) === bond) &&
      inEffect(r, effectiveDate),
  );
  if (!candidates.length) return { rule: null, reason: "no_rule" };
  const best = Math.max(...candidates.map(specificity));
  const top = candidates.filter((r) => specificity(r) === best);
  if (top.length > 1) return { rule: null, reason: "ambiguous", candidates: top };
  return { rule: top[0] as R };
}
