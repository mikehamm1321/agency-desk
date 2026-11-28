// Money is integer cents everywhere. Never floats for stored or compared amounts.

const MONEY_TEXT = /^\(?-?\$?\s*-?(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?\)?$/;

/**
 * Parses an amount as printed on a form ("52,340.18", "$1,200", "1200.5", "(35.00)") into integer cents.
 * Returns null for blank text. Throws on anything ambiguous (two decimal points, letters, misplaced commas,
 * more than two decimals) so a misread never turns silently into a number.
 */
export function parseMoneyToCents(text: string | null | undefined): number | null {
  if (text == null) return null;
  // A space between digits ("52 340.18") may be a misread separator or two numbers run together: refuse it.
  if (/\d\s+[\d.,]|[.,]\s+\d/.test(text)) throw new Error(`not an amount: ${JSON.stringify(text)}`);
  const t = text.trim().replace(/\s+/g, "");
  if (t === "" || t === "-" || t === "$") return null;
  if (!MONEY_TEXT.test(t)) throw new Error(`not an amount: ${JSON.stringify(text)}`);
  const negative = t.includes("-") || (t.startsWith("(") && t.endsWith(")"));
  const digits = t.replace(/[()$,-]/g, "");
  const [whole = "0", frac = ""] = digits.split(".");
  const cents = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents)) throw new Error(`amount out of range: ${JSON.stringify(text)}`);
  return negative ? -cents : cents;
}

/** Formats integer cents as US dollars: 5234018 -> "$52,340.18". */
export function formatCents(cents: number): string {
  if (!Number.isInteger(cents)) throw new Error(`cents must be an integer, got ${cents}`);
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, "0")}`;
}
