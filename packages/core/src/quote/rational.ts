// Exact fractions on BigInt, so rating never does float math on money. Values are cents unless a name says otherwise.

export interface Rational {
  readonly n: bigint;
  /** always positive */
  readonly d: bigint;
}

const abs = (x: bigint) => (x < 0n ? -x : x);
const gcd = (a: bigint, b: bigint): bigint => {
  a = abs(a);
  b = abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
};

function int(x: number, what: string): bigint {
  if (!Number.isSafeInteger(x)) throw new Error(`${what} must be a safe integer, got ${x}`);
  return BigInt(x);
}

export function ratio(n: bigint, d: bigint = 1n): Rational {
  if (d === 0n) throw new Error("division by zero");
  if (d < 0n) [n, d] = [-n, -d];
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}

/** An integer (cents, a count) as a fraction. */
export const whole = (x: number): Rational => ratio(int(x, "value"));
/** `x / d` for integers. */
export const frac = (x: number, d: number): Rational => ratio(int(x, "numerator"), int(d, "denominator"));
/** A factor in basis points (10000 = 1x). */
export const bps = (b: number): Rational => ratio(int(b, "basis points"), 10000n);

export const add = (a: Rational, b: Rational): Rational => ratio(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Rational, b: Rational): Rational => ratio(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (...xs: Rational[]): Rational => xs.reduce((a, b) => ratio(a.n * b.n, a.d * b.d), ratio(1n));
export const div = (a: Rational, b: Rational): Rational => ratio(a.n * b.d, a.d * b.n);
export const cmp = (a: Rational, b: Rational): number => {
  const x = a.n * b.d - b.n * a.d;
  return x < 0n ? -1 : x > 0n ? 1 : 0;
};
export const max = (a: Rational, b: Rational): Rational => (cmp(a, b) >= 0 ? a : b);

/** Floor division on BigInt (BigInt `/` truncates toward zero). */
export function floorDiv(n: bigint, d: bigint): bigint {
  if (d < 0n) [n, d] = [-n, -d];
  const q = n / d;
  return n % d !== 0n && n < 0n ? q - 1n : q;
}

/** Rounds to the nearest multiple of `step` (an integer), halves up, as `Math.round(v / step) * step` would on exact values. */
export function roundToStep(r: Rational, step: number): number {
  const s = int(step, "step");
  if (s <= 0n) throw new Error(`step must be positive, got ${step}`);
  const out = floorDiv(2n * r.n + s * r.d, 2n * s * r.d) * s;
  const num = Number(out);
  if (!Number.isSafeInteger(num)) throw new Error("amount out of range");
  return num;
}

