// POST /api/quote/estimate: { office, answers } -> the estimates from estimateQuote, computed with the office's
// rate settings. Cheap and stateless (no storage, no outside calls) and it never logs the answers.
import { z } from "zod";
import { OfficeSlug, QuoteAnswers } from "@agency/core/contracts";
import { estimateQuote, type QuoteEstimate } from "@agency/core/quote";
import { getQuoteOffice } from "./offices.ts";

export const EstimateRequest = z.object({ office: OfficeSlug, answers: QuoteAnswers }).strict();

export type EstimateResponse = { estimate: QuoteEstimate };
export type EstimateError = { error: "too_large" | "invalid_json" | "invalid_answers" | "office_not_found" };

/** Requests above this are refused before parsing (a real one is about 150 bytes). */
export const MAX_ESTIMATE_BODY_BYTES = 4096;

export function handleEstimate(bodyText: string): { status: number; body: EstimateResponse | EstimateError } {
  if (new TextEncoder().encode(bodyText).length > MAX_ESTIMATE_BODY_BYTES) return { status: 413, body: { error: "too_large" } };
  let json: unknown;
  try {
    json = JSON.parse(bodyText);
  } catch {
    return { status: 400, body: { error: "invalid_json" } };
  }
  const parsed = EstimateRequest.safeParse(json);
  if (!parsed.success) return { status: 400, body: { error: "invalid_answers" } };
  const office = getQuoteOffice(parsed.data.office);
  if (!office) return { status: 404, body: { error: "office_not_found" } };
  return { status: 200, body: { estimate: estimateQuote(parsed.data.answers, office.settings) } };
}
