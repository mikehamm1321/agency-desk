// Rate tables and carrier factors as data. Money is integer cents; factors are integer basis points (10000 = 1x).
// DEFAULT_RATE_SETTINGS holds the sample values of the legacy demo (legacy/quote/index.html, RATES and CARRIERS);
// an office supplies its own later.

/** Integer basis points: 10000 = 1x, 9300 = 0.93x. */
export type Bps = number;
/** Integer cents. */
export type Cents = number;

export type Business = "office" | "retail" | "food" | "landscaping" | "cleaning" | "construction" | "auto";
export type DrivingRecord = "clean" | "ticket" | "accident" | "dui";

export interface CarrierSetting {
  carrier: string;
  /** spreads the estimate: each carrier's price is the base times this factor */
  factorBps: Bps;
}

export interface RateSettings {
  /** estimates are rounded to this many cents (the demo shows whole $5 steps) */
  roundToCents: Cents;
  /** in the order they are shown */
  carriers: CarrierSetting[];
  auto: {
    baseYearCents: Record<"min" | "mid" | "full", Cents>;
    ageBps: Record<"16" | "21" | "25" | "65", Bps>;
    recordBps: Record<DrivingRecord, Bps>;
    milesBps: Record<"low" | "mid" | "high", Bps>;
    /** each vehicle after the first adds this share of the base */
    extraVehicleBps: Bps;
    /** SR-22 filing fee, added once a year on a DUI record */
    sr22FeeYearCents: Cents;
  };
  home: {
    /** per $100,000 of rebuild cost, a year */
    perHundredThousandYearCents: Cents;
    deductibleBps: Record<"500" | "1000" | "2500", Bps>;
    homeAgeBps: Record<"new" | "mid" | "old", Bps>;
    claimsBps: Record<"0" | "1" | "2", Bps>;
    brushBps: Bps;
  };
  renters: {
    baseMonthCents: Cents;
    /** belongings (in thousands of dollars) the base price covers */
    baseBelongingsThousands: number;
    /** per $10,000 of belongings above or below the base, a month */
    perTenThousandMonthCents: Cents;
    liability300MonthCents: Cents;
    minMonthCents: Cents;
  };
  life: {
    /** monthly price of $500,000 for 20 years, by age; ages in between are interpolated */
    monthCentsByAge: Array<{ age: number; cents: Cents }>;
    /** the amount (thousands) the table is for */
    tableAmountThousands: number;
    /** amounts up to the table amount: amount share times this */
    upToTableBps: Bps;
    /** amounts above the table amount: 1 plus each extra table amount times this */
    aboveTableBps: Bps;
    termBps: Record<"10" | "20" | "30", Bps>;
    smokerBps: Bps;
    femaleBps: Bps;
    minMonthCents: Cents;
  };
  gl: {
    baseMonthCents: Record<Business, Cents>;
    revenueBps: Record<"a" | "b" | "c" | "d", Bps>;
    perEmployeeBps: Bps;
    bopBps: Bps;
  };
  wc: {
    /** per $100 of payroll */
    perHundredPayrollCents: Record<Business, Cents>;
    minYearCents: Cents;
  };
  cauto: {
    perVehicleYearCents: Record<"car" | "pickup" | "box" | "tow", Cents>;
    radiusBps: Record<"local" | "regional", Bps>;
    recordBps: Record<DrivingRecord, Bps>;
  };
  event: {
    guestsCents: Record<"a" | "b" | "c" | "d", Cents>;
    liquorCents: Cents;
    /** each day after the first adds this share */
    extraDayBps: Bps;
  };
}

const RECORD_BPS: Record<DrivingRecord, Bps> = { clean: 10000, ticket: 12000, accident: 14000, dui: 20000 };

export const DEFAULT_RATE_SETTINGS: RateSettings = {
  roundToCents: 500,
  carriers: [
    { carrier: "Carrier A", factorBps: 9300 },
    { carrier: "Carrier B", factorBps: 10000 },
    { carrier: "Carrier C", factorBps: 10800 },
  ],
  auto: {
    baseYearCents: { min: 90000, mid: 150000, full: 260000 },
    ageBps: { "16": 21000, "21": 14500, "25": 10000, "65": 11000 },
    recordBps: { ...RECORD_BPS },
    milesBps: { low: 9200, mid: 10000, high: 10800 },
    extraVehicleBps: 8500,
    sr22FeeYearCents: 2500,
  },
  home: {
    perHundredThousandYearCents: 62000,
    deductibleBps: { "500": 11000, "1000": 10000, "2500": 8800 },
    homeAgeBps: { new: 9000, mid: 10000, old: 11500 },
    claimsBps: { "0": 10000, "1": 12000, "2": 14500 },
    brushBps: 13500,
  },
  renters: { baseMonthCents: 1300, baseBelongingsThousands: 20, perTenThousandMonthCents: 250, liability300MonthCents: 150, minMonthCents: 900 },
  life: {
    monthCentsByAge: [
      { age: 25, cents: 2200 }, { age: 30, cents: 2500 }, { age: 35, cents: 3000 }, { age: 40, cents: 4500 },
      { age: 45, cents: 7000 }, { age: 50, cents: 10500 }, { age: 55, cents: 16500 }, { age: 60, cents: 26000 },
    ],
    tableAmountThousands: 500,
    upToTableBps: 11000,
    aboveTableBps: 9000,
    termBps: { "10": 7500, "20": 10000, "30": 15000 },
    smokerBps: 35000,
    femaleBps: 8500,
    minMonthCents: 1200,
  },
  gl: {
    baseMonthCents: { office: 3000, retail: 4500, food: 7000, landscaping: 6000, cleaning: 5500, construction: 9500, auto: 8500 },
    revenueBps: { a: 8500, b: 10000, c: 13000, d: 17000 },
    perEmployeeBps: 300,
    bopBps: 16000,
  },
  wc: {
    perHundredPayrollCents: { office: 25, retail: 140, food: 180, landscaping: 450, cleaning: 350, construction: 650, auto: 320 },
    minYearCents: 75000,
  },
  cauto: {
    perVehicleYearCents: { car: 150000, pickup: 180000, box: 320000, tow: 750000 },
    radiusBps: { local: 10000, regional: 12500 },
    recordBps: { ...RECORD_BPS },
  },
  event: { guestsCents: { a: 11500, b: 18000, c: 26000, d: 34000 }, liquorCents: 27500, extraDayBps: 6000 },
};

/** Throws unless every number in the settings is a non-negative safe integer and the tables are usable. */
export function assertRateSettings(s: RateSettings): void {
  const walk = (v: unknown, path: string): void => {
    if (typeof v === "number") {
      if (!Number.isSafeInteger(v) || v < 0) throw new Error(`rate setting ${path} must be a non-negative integer, got ${v}`);
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
  };
  walk(s, "");
  if (s.roundToCents < 1) throw new Error("rate setting roundToCents must be at least 1");
  if (!s.carriers.length) throw new Error("rate settings need at least one carrier");
  if (!s.life.monthCentsByAge.length) throw new Error("rate settings need a life table");
  if (s.life.tableAmountThousands < 1) throw new Error("rate setting life.tableAmountThousands must be at least 1");
  const ages = s.life.monthCentsByAge.map((r) => r.age);
  if (ages.some((a, i) => i > 0 && a <= (ages[i - 1] as number))) throw new Error("rate setting life.monthCentsByAge must be in rising age order");
}
