// Token usage and cost. Costs are integer units of 0.1 micro-dollar (1e-7 USD) so sums stay exact; they are
// reporting numbers, not money we store.

/** Price per token in 0.1 micro-dollar units (USD per million tokens x 10). Claude API first-party rates. */
export const PRICES: Record<string, { input: number; output: number; cacheWrite: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 40, output: 200, cacheWrite: 50, cacheRead: 2 },
  "claude-opus-5": { input: 50, output: 250, cacheWrite: 63, cacheRead: 5 },
  "claude-opus-4-8": { input: 50, output: 250, cacheWrite: 63, cacheRead: 5 },
  "claude-sonnet-5-5": { input: 20, output: 100, cacheWrite: 25, cacheRead: 1 },
  "claude-sonnet-5": { input: 20, output: 100, cacheWrite: 25, cacheRead: 2 },
};
const DEFAULT_PRICE = PRICES["claude-opus-4-8"] as (typeof PRICES)[string];

export interface Usage {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  /** Cost in 1e-7 USD. */
  cost: number;
}

export const emptyUsage = (): Usage => ({ calls: 0, inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0, cost: 0 });

export interface ApiUsage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

/** Usage of one reply, priced at the model that served it (a fallback model may differ from the one asked). */
export function usageOf(u: ApiUsage, model: string): Usage {
  const p = PRICES[model] ?? DEFAULT_PRICE;
  const cw = u.cache_creation_input_tokens ?? 0;
  const cr = u.cache_read_input_tokens ?? 0;
  return {
    calls: 1, inputTokens: u.input_tokens, outputTokens: u.output_tokens, cacheWriteTokens: cw, cacheReadTokens: cr,
    cost: u.input_tokens * p.input + u.output_tokens * p.output + cw * p.cacheWrite + cr * p.cacheRead,
  };
}

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    calls: a.calls + b.calls, inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens, cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cost: a.cost + b.cost,
  };
}

export const COST_UNITS_PER_USD = 10_000_000;

export function usd(cost: number): number {
  return cost / COST_UNITS_PER_USD;
}

/** Before a document costs anything we assume this much (0.40 USD: a PDF page, a classify and two reads at high effort). */
export const PRIOR_COST_PER_DOCUMENT = 4_000_000;

/**
 * Live evaluation budget: may the next document start? It may only if what has been spent plus a pessimistic guess
 * for the next one (1.5x the mean so far, never below the prior) stays within the cap.
 */
export function budgetAllows(spent: number, documentsDone: number, maxCost: number): boolean {
  const mean = documentsDone > 0 ? spent / documentsDone : 0;
  const next = Math.max(PRIOR_COST_PER_DOCUMENT, Math.ceil(mean * 1.5));
  return spent + next <= maxCost;
}
