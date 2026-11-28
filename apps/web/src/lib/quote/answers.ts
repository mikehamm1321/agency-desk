// Form values <-> QuoteAnswers. The browser only shapes and checks answers here; it never prices them.
import { QuoteAnswers, type Language, type QuoteLine } from "@agency/core/contracts";
import { DEFAULT_ZIP, QUESTIONS, type Question } from "./questions.ts";

/** What the form holds: every value as typed or picked. */
export type RawAnswers = Record<string, string>;

export function defaultRaw(line: QuoteLine): RawAnswers {
  const raw: RawAnswers = {};
  for (const q of QUESTIONS[line]) raw[q.k] = q.t === "zip" ? DEFAULT_ZIP : String(q.v);
  return raw;
}

const toNumber = (s: string | undefined): number => {
  const t = (s ?? "").trim();
  return /^-?\d+$/.test(t) ? Number(t) : Number.NaN;
};

/** The answers object the API receives. Not validated: the server checks it with `QuoteAnswers`. */
export function toAnswers(line: QuoteLine, raw: RawAnswers): Record<string, unknown> {
  const out: Record<string, unknown> = { line };
  for (const q of QUESTIONS[line]) {
    const v = raw[q.k];
    out[q.k] = q.t === "num" ? toNumber(v) : (v ?? "").trim();
  }
  return out;
}

export type FieldProblem = { k: string; kind: "zip" | "range" | "choice" };

/** Fields the server would refuse, so the form can point at them before sending. Same schema as the server. */
export function answerProblems(line: QuoteLine, raw: RawAnswers): FieldProblem[] {
  const parsed = QuoteAnswers.safeParse(toAnswers(line, raw));
  if (parsed.success) return [];
  const keys = new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "")));
  return QUESTIONS[line].filter((q) => keys.has(q.k)).map((q) => ({ k: q.k, kind: q.t === "zip" ? "zip" : q.t === "num" ? "range" : "choice" }));
}

const pick = (w: readonly [string, string], lang: Language) => w[lang === "es" ? 1 : 0];

/** One line summing up the answers, as the agency would read them ("Vehicles: 2 · Coverage: Full coverage · ZIP 95076"). */
export function answerSummary(answers: QuoteAnswers, lang: Language): string {
  const a = answers as unknown as Record<string, string | number>;
  const parts = QUESTIONS[answers.line].filter((q): q is Exclude<Question, { t: "zip" }> => q.t !== "zip").map((q) => {
    const v = String(a[q.k]);
    const shown = q.t === "num" ? v : pick(q.o[v] ?? [v, v], lang);
    return `${pick(q.label, lang)}: ${shown}`;
  });
  if ("zip" in answers) parts.push(`${lang === "es" ? "CP" : "ZIP"} ${answers.zip}`);
  return parts.join(" · ");
}
