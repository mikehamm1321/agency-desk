// The calculator's lines and questions, taken from the legacy demo (legacy/quote/index.html, `TYPES` and `Q`).
// Keys and option values match `QuoteAnswers` in @agency/core exactly. Words only: no rates live here.
import type { QuoteLine } from "@agency/core/contracts";

/** [English, Spanish] */
export type Words = readonly [en: string, es: string];

export type Question =
  | { k: "zip"; t: "zip" }
  | { k: string; t: "num"; min: number; max: number; step?: number; v: number; label: Words; hint?: Words }
  | { k: string; t: "chips" | "select"; v: string; label: Words; o: Record<string, Words>; wide?: boolean };

export const LINES: ReadonlyArray<{ id: QuoteLine; group: "personal" | "business" }> = [
  { id: "auto", group: "personal" }, { id: "home", group: "personal" }, { id: "renters", group: "personal" }, { id: "life", group: "personal" },
  { id: "gl", group: "business" }, { id: "wc", group: "business" }, { id: "cauto", group: "business" }, { id: "event", group: "business" },
];

export const isQuoteLine = (s: unknown): s is QuoteLine => typeof s === "string" && LINES.some((l) => l.id === s);

const BIZ: Record<string, Words> = {
  office: ["Office or consulting", "Oficina o consultoría"], retail: ["Retail shop", "Tienda"],
  food: ["Restaurant or food truck", "Restaurante o food truck"], landscaping: ["Landscaping", "Jardinería"],
  cleaning: ["Cleaning", "Limpieza"], construction: ["Contractor", "Contratista"], auto: ["Auto repair", "Taller mecánico"],
};
const RECORD: Record<string, Words> = {
  clean: ["Clean", "Limpio"], ticket: ["1 ticket", "1 multa"], accident: ["1 at-fault accident", "1 accidente por su culpa"],
  dui: ["DUI or suspension (SR-22)", "DUI o suspensión (SR-22)"],
};
const YES_NO: Record<string, Words> = { no: ["No", "No"], yes: ["Yes", "Sí"] };
const ZIP = { k: "zip", t: "zip" } as const;

export const QUESTIONS: Record<QuoteLine, readonly Question[]> = {
  auto: [
    ZIP,
    { k: "cars", t: "num", min: 1, max: 6, v: 1, label: ["Vehicles", "Vehículos"] },
    { k: "age", t: "chips", v: "25", label: ["Youngest driver's age", "Edad del conductor más joven"],
      o: { "16": ["16 to 20", "16 a 20"], "21": ["21 to 24", "21 a 24"], "25": ["25 to 64", "25 a 64"], "65": ["65+", "65+"] } },
    { k: "record", t: "chips", v: "clean", label: ["Driving record (3 years)", "Historial de manejo (3 años)"], o: RECORD, wide: true },
    { k: "cov", t: "chips", v: "full", label: ["Coverage", "Cobertura"], wide: true,
      o: { min: ["State minimum", "Mínimo estatal"], mid: ["Liability 100/300", "Responsabilidad civil 100/300"], full: ["Full coverage", "Cobertura completa"] } },
    { k: "miles", t: "chips", v: "mid", label: ["Miles a year", "Millas al año"], wide: true,
      o: { low: ["Under 7,500", "Menos de 7,500"], mid: ["7,500 to 15,000", "7,500 a 15,000"], high: ["Over 15,000", "Más de 15,000"] } },
  ],
  home: [
    ZIP,
    { k: "dwell", t: "num", min: 100, max: 2000, step: 25, v: 400, label: ["Cost to rebuild (thousands)", "Costo de reconstrucción (miles)"],
      hint: ["400 = $400,000", "400 = $400,000"] },
    { k: "hage", t: "chips", v: "mid", label: ["Age of the home", "Antigüedad de la casa"],
      o: { new: ["Under 15 years", "Menos de 15 años"], mid: ["15 to 40 years", "15 a 40 años"], old: ["Over 40 years", "Más de 40 años"] } },
    { k: "ded", t: "chips", v: "1000", label: ["Deductible", "Deducible"], o: { "500": ["$500", "$500"], "1000": ["$1,000", "$1,000"], "2500": ["$2,500", "$2,500"] } },
    { k: "claims", t: "chips", v: "0", label: ["Claims in the last 5 years", "Reclamos en los últimos 5 años"],
      o: { "0": ["None", "Ninguno"], "1": ["One", "Uno"], "2": ["Two or more", "Dos o más"] } },
    { k: "brush", t: "chips", v: "no", label: ["Near brush or wildfire areas?", "¿Cerca de monte, matorral o zona de incendios forestales?"], o: YES_NO },
  ],
  renters: [
    ZIP,
    { k: "stuff", t: "chips", v: "20", label: ["Belongings to cover", "Pertenencias a cubrir"], wide: true,
      o: { "15": ["$15,000", "$15,000"], "20": ["$20,000", "$20,000"], "30": ["$30,000", "$30,000"], "50": ["$50,000", "$50,000"] } },
    { k: "liab", t: "chips", v: "100", label: ["Liability", "Responsabilidad civil"], o: { "100": ["$100,000", "$100,000"], "300": ["$300,000", "$300,000"] } },
  ],
  life: [
    { k: "lage", t: "num", min: 18, max: 65, v: 35, label: ["Age", "Edad"] },
    { k: "sex", t: "chips", v: "m", label: ["Sex", "Sexo"], o: { m: ["Male", "Hombre"], f: ["Female", "Mujer"] } },
    { k: "amt", t: "chips", v: "500", label: ["Coverage amount", "Monto de cobertura"], wide: true,
      o: { "250": ["$250,000", "$250,000"], "500": ["$500,000", "$500,000"], "750": ["$750,000", "$750,000"], "1000": ["$1,000,000", "$1,000,000"] } },
    { k: "term", t: "chips", v: "20", label: ["Term", "Plazo"], o: { "10": ["10 years", "10 años"], "20": ["20 years", "20 años"], "30": ["30 years", "30 años"] } },
    { k: "smoke", t: "chips", v: "no", label: ["Tobacco in the last 12 months?", "¿Tabaco en los últimos 12 meses?"], o: YES_NO },
  ],
  gl: [
    ZIP,
    { k: "biz", t: "select", v: "construction", label: ["Type of business", "Tipo de negocio"], o: BIZ },
    { k: "rev", t: "chips", v: "b", label: ["Yearly revenue", "Ingresos anuales"], wide: true,
      o: { a: ["Under $100k", "Menos de $100k"], b: ["$100k to $500k", "$100k a $500k"], c: ["$500k to $1M", "$500k a $1M"], d: ["Over $1M", "Más de $1M"] } },
    { k: "emp", t: "num", min: 0, max: 50, v: 3, label: ["Employees", "Empleados"] },
    { k: "bop", t: "chips", v: "no", label: ["Add your building and equipment (BOP package)?", "¿Agregar su local y equipo (paquete BOP)?"], o: YES_NO },
  ],
  wc: [
    ZIP,
    { k: "biz", t: "select", v: "landscaping", label: ["Type of work", "Tipo de trabajo"], o: BIZ },
    { k: "emp", t: "num", min: 1, max: 50, v: 3, label: ["Employees", "Empleados"] },
    { k: "pay", t: "num", min: 20, max: 5000, step: 5, v: 100, label: ["Yearly payroll (thousands)", "Nómina anual (miles)"],
      hint: ["100 = $100,000", "100 = $100,000"] },
  ],
  cauto: [
    ZIP,
    { k: "veh", t: "chips", v: "pickup", label: ["Type of vehicle", "Tipo de vehículo"], wide: true,
      o: { car: ["Car or SUV", "Auto o SUV"], pickup: ["Pickup or van", "Pickup o van"], box: ["Box truck", "Camión de caja"], tow: ["Tow truck", "Grúa"] } },
    { k: "n", t: "num", min: 1, max: 20, v: 2, label: ["How many", "Cuántos"] },
    { k: "radius", t: "chips", v: "local", label: ["How far they drive", "Distancia de manejo"],
      o: { local: ["Local (under 50 mi)", "Local (menos de 50 mi)"], regional: ["Regional", "Regional"] } },
    { k: "record", t: "chips", v: "clean", label: ["Drivers' records", "Historial de los conductores"], o: RECORD, wide: true },
  ],
  event: [
    ZIP,
    { k: "guests", t: "chips", v: "b", label: ["Guests", "Invitados"], wide: true,
      o: { a: ["Under 100", "Menos de 100"], b: ["100 to 250", "100 a 250"], c: ["250 to 500", "250 a 500"], d: ["500 to 1,000", "500 a 1,000"] } },
    { k: "days", t: "num", min: 1, max: 5, v: 1, label: ["Days", "Días"] },
    { k: "alc", t: "chips", v: "no", label: ["Alcohol served?", "¿Se sirve alcohol?"], o: YES_NO },
  ],
};

/** The ZIP the demo starts with (Watsonville). */
export const DEFAULT_ZIP = "95076";
