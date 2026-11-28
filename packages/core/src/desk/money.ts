// The desk's money helpers (legacy agencybill/money.js). Money is integer cents; rates are integer basis points
// (15% = 1500). Text and numbers are read as decimal text, never through float math.

const DIGITS = /^\d+(\.\d{1,2})?$/;
const PARENS = /^\(.*\)$/;

// Error messages never repeat the input: a misplaced value could be a client's number.
function hundredths(dollars: string, frac: string): number {
  // exact: when the result is a safe integer, so is every step
  const cents = Number(dollars) * 100 + Number((frac + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents)) throw new RangeError("amount out of range");
  return cents;
}

const NUMBER_TEXT = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/;

/** Dollars as a JS number -> cents, from its shortest decimal text ("1.005", "1e+21"), rounded half up exactly. */
function numberToCents(v: number): number {
  const m = NUMBER_TEXT.exec(String(v));
  if (!m) throw new RangeError("not an amount");
  const digits = BigInt((m[2] ?? "") + (m[3] ?? ""));
  const scale = (m[3] ?? "").length - Number(m[4] ?? 0) - 2; // cents = digits / 10^scale
  const signed = m[1] ? -digits : digits;
  let cents: bigint;
  if (scale <= 0) cents = signed * 10n ** BigInt(-scale);
  else {
    const d = 10n ** BigInt(scale);
    const n = 2n * signed + d, den = 2n * d; // floor(x + 1/2)
    cents = n / den - (n % den !== 0n && n < 0n ? 1n : 0n);
  }
  const out = Number(cents);
  if (!Number.isSafeInteger(out)) throw new RangeError("amount out of range");
  return out === 0 ? 0 : out;
}

/**
 * "$1,234.56", "1234.5", "(450.00)", 450 -> integer cents, or null if blank or unreadable.
 * Text takes at most two decimals. A number is dollars, read from the decimal text it prints as and rounded to the
 * cent half up in exact math (1.005 -> 101, where float math gave 100).
 * Throws on a double negative ("(-5)", "--5") and on amounts too large for exact cents.
 */
export function toCents(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? numberToCents(v) : null;
  let s = String(v).trim();
  let negatives = 0;
  if (PARENS.test(s)) { negatives++; s = s.slice(1, -1); }
  s = s.replace(/[$,\s]/g, "");
  if (s.startsWith("-")) { negatives++; s = s.slice(1); }
  // a second sign after the first ("(-5)", "--5", "-(5)") is ambiguous: refuse it rather than guess
  if (negatives > 1 || (negatives && (s.startsWith("-") || PARENS.test(s)))) throw new Error("double negative amount");
  if (!DIGITS.test(s)) return null;
  const [dollars = "0", frac = ""] = s.split(".");
  const cents = hundredths(dollars, frac);
  // no negative zero: "-0.00" is 0
  return negatives && cents ? -cents : cents;
}

function assertInteger(x: unknown, what: string): asserts x is number {
  if (typeof x !== "number" || !Number.isInteger(x)) throw new TypeError(`${what} must be an integer`);
}

/** Integer cents -> "$1,234.56"; null or undefined -> "—". Throws on anything that is not integer cents. */
export function formatCents(c: number | null | undefined): string {
  if (c === null || c === undefined) return "—";
  assertInteger(c, "cents");
  const abs = Math.abs(c);
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  return `${c < 0 ? "-" : ""}$${dollars}.${String(abs % 100).padStart(2, "0")}`;
}

/** "15%", "12.5", 15 -> basis points, or null if blank or unreadable (at most two decimals, no sign). */
export function toBps(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).replace(/[%\s]/g, "");
  if (!DIGITS.test(s)) return null;
  const [whole = "0", frac = ""] = s.split(".");
  return hundredths(whole, frac);
}

/** Basis points -> "12.5%", "15%", "-0.01%"; null or undefined -> "—". Throws on anything that is not integer bps. */
export function formatBps(bps: number | null | undefined): string {
  if (bps === null || bps === undefined) return "—";
  assertInteger(bps, "basis points");
  const abs = Math.abs(bps);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const sign = bps < 0 ? "-" : "";
  return frac ? `${sign}${whole}.${String(frac).padStart(2, "0").replace(/0$/, "")}%` : `${sign}${whole}%`;
}

/** Floor division on BigInt (BigInt `/` truncates toward zero). */
function floorDiv(n: bigint, d: bigint): bigint {
  const q = n / d;
  return n % d !== 0n && (n < 0n) !== (d < 0n) ? q - 1n : q;
}

/**
 * Commission on a base at a rate, rounded half up to the cent, in exact integer math.
 * null when either is missing or the base is negative; throws when either is not an integer.
 */
export function commissionFromRate(baseCents: number | null | undefined, bps: number | null | undefined): number | null {
  if (baseCents === null || baseCents === undefined || bps === null || bps === undefined) return null;
  assertInteger(baseCents, "base cents");
  assertInteger(bps, "basis points");
  if (baseCents < 0) return null;
  const out = Number(floorDiv(BigInt(baseCents) * BigInt(bps) + 5000n, 10000n));
  if (!Number.isSafeInteger(out)) throw new RangeError("commission out of range");
  return out;
}
