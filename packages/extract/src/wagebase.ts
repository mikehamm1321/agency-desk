// Social security wage base by tax year (SSA "Contribution and Benefit Base"), in cents. Box 3 + box 7 of a W-2
// may not exceed it. Add a year when the SSA announces it (each October).
export const SS_WAGE_BASE: Record<number, number> = {
  2020: 13_770_000,
  2021: 14_280_000,
  2022: 14_700_000,
  2023: 16_020_000,
  2024: 16_860_000,
  2025: 17_610_000,
  2026: 18_450_000,
};

export const SS_RATE = { num: 62, den: 1000 } as const; // 6.2%
export const MEDICARE_RATE = { num: 145, den: 10_000 } as const; // 1.45%
export const ADDITIONAL_MEDICARE = { threshold: 20_000_000, num: 9, den: 1000 } as const; // 0.9% over $200,000

/** Percent of an amount in cents, rounded half up to the cent. */
export function pctOf(cents: number, num: number, den: number): number {
  return Math.round((cents * num) / den);
}
