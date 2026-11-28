// Calculator copy in English and Spanish, from the legacy demo's `T.en` and `T.es`, reviewed in AD-051/AD-052.
// Every price is a rough price an agent confirms: never call it a quote, an offer, a firm price or coverage, and never
// promise a callback. "the agency" / "la agencia" is the one name for the office. Spanish uses "usted".
// Demo-only lines say nothing is sent.
import type { Language, QuoteLine } from "@agency/core/contracts";
import type { QuoteFactor } from "@agency/core/quote";

export interface Copy {
  demoBanner: string;
  tagline: string;
  h1: string;
  lede: (demo: boolean) => string;
  steps: readonly [string, string, string, string];
  typeH: string;
  typeSub: string;
  personal: string;
  business: string;
  infoSub: (demo: boolean) => string;
  zip: string;
  zipHint: (demo: boolean) => string;
  seeEstimate: string;
  loading: string;
  /** visually hidden word before a field error */
  errorPrefix: string;
  /** read aloud before a finished step's tick */
  stepDone: string;
  stepsLabel: string;
  languageLabel: string;
  /** read aloud between the two ends of a range instead of the dash */
  to: string;
  changeType: string;
  estLabel: (demo: boolean, line: string) => string;
  agentConfirms: string;
  perMonth: string;
  perYear: string;
  perEvent: (days: number) => string;
  compare: (demo: boolean) => string;
  lowest: string;
  carrierHint: string;
  disclaimer: (demo: boolean) => string;
  whyH: string;
  request: string;
  changeAnswers: string;
  contactH: string;
  contactSub: (demo: boolean) => string;
  name: string;
  phone: string;
  bestH: string;
  best: { am: string; pm: string; text: string };
  send: string;
  sending: string;
  retry: string;
  back: string;
  doneH: (office: string) => string;
  doneP: (demo: boolean) => string;
  ticketH: string;
  deskP: string;
  again: string;
  tk: { type: string; est: string; carrier: string; name: string; phone: string; best: string; answers: string };
  errors: {
    fix: string;
    zip: string;
    range: (min: number, max: number, step: number) => string;
    choice: string;
    network: string;
    name: string;
    phone: string;
    /** the request did not reach the agency; the visitor can try again. `phone` is the agency's, when it has one */
    sendFailed: (office: string, phone?: string | null) => string;
  };
  footer: (demo: boolean) => string;
  notFoundH: string;
  notFoundP: string;
  frameTitle: string;
  lines: Record<QuoteLine, readonly [string, string]>;
  factors: Record<QuoteFactor, string>;
}

// The agency's phone in a "call the agency" next step: "Sample Agency at (555) 010-0100", or the name alone when the
// agency has no phone. The pages turn the number into a tel: link (telParts below).
/** "<name> at <phone>", or the name alone. */
export const callEn = (office: string, phone?: string | null) => (phone ? `${office} at ${phone}` : office);
/** "<name> al <phone>", or the name alone (after "llame a" / "a"). */
export const callEs = (office: string, phone?: string | null) => (phone ? `${office} al ${phone}` : office);

const en: Copy = {
  demoBanner: "Demo with sample prices. Use made-up details. Nothing is sent or saved, and no coverage is created.",
  tagline: "Rough price calculator",
  h1: "Get a rough price in a minute.",
  lede: (demo) => demo
    ? "Pick a type of insurance, answer a few questions, and see sample prices from three carriers side by side. Then send it to the agency, and an agent will confirm the final price."
    : "Pick a type of insurance, answer a few questions, and see rough prices from several carriers side by side. Then send it to the agency, and an agent will confirm the final price.",
  steps: ["Type", "A few questions", "Estimate", "Sent"],
  typeH: "What would you like to insure?",
  typeSub: "Pick one to start. You can come back for another.",
  personal: "For you and your family",
  business: "For your business",
  infoSub: (demo) => demo ? "These are the questions an agent asks first. Prices use sample rates." : "These are the questions an agent asks first.",
  zip: "ZIP code",
  zipHint: (demo) => demo ? "Used to show where you are; sample rates don't change by ZIP." : "Helps the agent check prices for your area.",
  seeEstimate: "See my estimate",
  loading: "Working it out…",
  errorPrefix: "Error:",
  stepDone: "Done:",
  stepsLabel: "Steps",
  languageLabel: "Language",
  to: "to",
  changeType: "Change type",
  estLabel: (demo, line) => `${demo ? "Sample price" : "Rough price"} · ${line}`,
  agentConfirms: "An agent will confirm the final price.",
  perMonth: "a month",
  perYear: "a year",
  perEvent: (d) => (d > 1 ? `for ${d} days` : "for one day"),
  compare: (demo) => (demo ? "Three sample carriers" : "Carriers side by side"),
  lowest: "Lowest estimate",
  carrierHint: "Choose the carrier you want the agent to start with.",
  disclaimer: (demo) => `${demo
    ? "A sample price for a demo, not a quote or an offer of coverage."
    : "A rough price, not a quote or an offer of coverage."} Final prices come from the carriers through a licensed agent, after they confirm your details. Sending this request does not give you coverage. You have coverage only when the agency tells you your policy is in effect.`,
  whyH: "What moves this price",
  request: "Send to an agent",
  changeAnswers: "Change answers",
  contactH: "Your contact details",
  contactSub: (demo) => (demo
    ? "Use made-up details: this demo sends nothing."
    : "An agent will contact you to go over prices from the carriers. Final prices can differ."),
  name: "Full name",
  phone: "Phone, 10 digits",
  bestH: "How and when should we reach you?",
  best: { am: "In the morning", pm: "In the afternoon", text: "Text me" },
  send: "Send request",
  sending: "Sending…",
  retry: "Try again",
  back: "Back",
  doneH: (office) => `Request sent to ${office}`,
  doneP: (demo) => `An agent will check your details and contact you with prices from the carriers. Final prices can differ.${demo
    ? " Nothing was actually sent in this demo." : ""}`,
  ticketH: "What the agency receives",
  deskP: "On the agency side, the request lands in the Office Desk with everything needed to price it, next to renewals and carrier replies.",
  again: "Start another estimate",
  tk: { type: "Type", est: "Rough price", carrier: "Chosen", name: "Name", phone: "Phone", best: "Reach", answers: "Answers" },
  errors: {
    fix: "Check the answers marked above.",
    zip: "Enter a 5-digit ZIP code.",
    range: (min, max, step) => `Enter a whole number from ${min} to ${max}${step > 1 ? `, in steps of ${step}` : ""}.`,
    choice: "Pick one.",
    network: "Could not get an estimate. Check your connection and try again.",
    name: "Enter your name.",
    phone: "Enter a 10-digit phone number.",
    sendFailed: (office, phone) => `Your request was not sent. Check your connection and try again. If it keeps happening, call ${callEn(office, phone)}.`,
  },
  footer: (demo) => demo
    ? "A demo by Michael Hammill Consulting. Sample Agency, the carriers and the prices are made up; baselines come from published 2026 averages."
    : "Prices here are rough. A licensed agent confirms every price.",
  notFoundH: "Calculator not found",
  notFoundP: "Check the link from the agency's website.",
  frameTitle: "Insurance price calculator",
  lines: {
    auto: ["Auto", "Cars and trucks you drive"], home: ["Home", "The house and what's in it"],
    renters: ["Renters", "Your things and liability"], life: ["Life", "Term life for your family"],
    gl: ["General liability", "Injuries and damage at work"], wc: ["Workers' comp", "Required with employees"],
    cauto: ["Commercial auto", "Work trucks and vans"], event: ["Special event", "Weddings, quinceañeras, fairs"],
  },
  factors: {
    driver_age_and_record: "Youngest driver's age and the driving record move it the most",
    full_coverage: "Full coverage adds collision and comprehensive (theft, fire and other damage)",
    dui_sr22: "A DUI (driving under the influence) needs an SR-22 form, which raises the price",
    rebuild_cost: "Cost to rebuild, not the market price, sets the base",
    brush_wildland: "Homes near brush or wildfire areas cost more in California",
    higher_deductible: "A higher deductible lowers the price",
    belongings_value: "Mostly how much your things are worth",
    liability: "Liability covers someone hurt in your home",
    age_and_tobacco: "Age and tobacco matter most",
    term_length: "Longer terms cost more each month",
    medical_exam: "A medical exam can change the final price",
    business_type: "Type of work sets the base: contractors pay more than offices",
    revenue_and_employees: "Revenue and employees raise it",
    bop: "A business owner's policy (BOP) adds your building and equipment",
    payroll_and_work_type: "Payroll and the type of work set the price",
    minimum_premium: "There is a minimum yearly premium",
    required_with_employees: "Required in California with even one employee",
    vehicle_size: "Vehicle size matters most",
    radius_and_records: "Longer routes and driver records raise it",
    guest_count: "The number of guests sets the base",
    alcohol: "Serving alcohol adds liquor liability",
  },
};

const es: Copy = {
  demoBanner: "Demostración con precios de muestra. Use datos ficticios. No se envía ni guarda nada, y no se crea ninguna cobertura.",
  tagline: "Calculadora de precio aproximado",
  h1: "Un precio aproximado en un minuto.",
  lede: (demo) => demo
    ? "Elija un tipo de seguro, conteste unas preguntas y vea precios de muestra de tres aseguradoras lado a lado. Luego envíelo a la agencia y un agente le confirmará el precio final."
    : "Elija un tipo de seguro, conteste unas preguntas y vea precios aproximados de varias aseguradoras lado a lado. Luego envíelo a la agencia y un agente le confirmará el precio final.",
  steps: ["Tipo", "Unas preguntas", "Precio", "Enviado"],
  typeH: "¿Qué desea asegurar?",
  typeSub: "Elija uno para empezar. Puede regresar por otro.",
  personal: "Para usted y su familia",
  business: "Para su negocio",
  infoSub: (demo) => demo ? "Son las preguntas que un agente hace primero. Los precios usan tarifas de muestra." : "Son las preguntas que un agente hace primero.",
  zip: "Código postal",
  zipHint: (demo) => demo ? "Solo muestra dónde está; las tarifas de muestra no cambian por código postal." : "Ayuda al agente a revisar precios para su zona.",
  seeEstimate: "Ver mi precio aproximado",
  loading: "Calculando…",
  errorPrefix: "Error:",
  stepDone: "Hecho:",
  stepsLabel: "Pasos",
  languageLabel: "Idioma",
  to: "a",
  changeType: "Cambiar tipo",
  estLabel: (demo, line) => `${demo ? "Precio de muestra" : "Precio aproximado"} · ${line}`,
  agentConfirms: "Un agente le confirmará el precio final.",
  perMonth: "al mes",
  perYear: "al año",
  perEvent: (d) => (d > 1 ? `por ${d} días` : "por un día"),
  compare: (demo) => (demo ? "Tres aseguradoras de muestra" : "Aseguradoras lado a lado"),
  lowest: "Precio más bajo",
  carrierHint: "Elija la aseguradora con la que quiere que el agente empiece.",
  disclaimer: (demo) => `${demo
    ? "Un precio de muestra para una demostración, no una cotización ni una oferta de cobertura."
    : "Un precio aproximado, no una cotización ni una oferta de cobertura."} Los precios finales vienen de las aseguradoras a través de un agente con licencia, después de confirmar sus datos. Enviar esta solicitud no le da cobertura. Tiene cobertura solo cuando la agencia le confirme que su póliza está vigente.`,
  whyH: "Qué mueve este precio",
  request: "Enviar a un agente",
  changeAnswers: "Cambiar respuestas",
  contactH: "Sus datos de contacto",
  contactSub: (demo) => (demo
    ? "Use datos ficticios: esta demostración no envía nada."
    : "Un agente se comunicará con usted para revisar los precios de las aseguradoras. El precio final puede cambiar."),
  name: "Nombre completo",
  phone: "Teléfono, 10 dígitos",
  bestH: "¿Cómo y cuándo le podemos contactar?",
  best: { am: "Por la mañana", pm: "Por la tarde", text: "Por mensaje de texto" },
  send: "Enviar solicitud",
  sending: "Enviando…",
  retry: "Intentar de nuevo",
  back: "Atrás",
  doneH: (office) => `Solicitud enviada a ${office}`,
  doneP: (demo) => `Un agente revisará sus datos y se comunicará con usted con los precios de las aseguradoras. El precio final puede cambiar.${demo
    ? " En esta demostración no se envió nada." : ""}`,
  ticketH: "Lo que recibe la agencia",
  deskP: "Del lado de la agencia, la solicitud llega al Office Desk con todo lo necesario para dar el precio, junto a renovaciones y respuestas de aseguradoras.",
  again: "Hacer otro cálculo",
  tk: { type: "Tipo", est: "Precio aproximado", carrier: "Elegida", name: "Nombre", phone: "Teléfono", best: "Contacto", answers: "Respuestas" },
  errors: {
    fix: "Revise las respuestas marcadas arriba.",
    zip: "Escriba un código postal de 5 dígitos.",
    range: (min, max, step) => `Escriba un número entero de ${min} a ${max}${step > 1 ? `, de ${step} en ${step}` : ""}.`,
    choice: "Elija una opción.",
    network: "No se pudo calcular el precio. Revise su conexión e intente de nuevo.",
    name: "Escriba su nombre.",
    phone: "Escriba un teléfono de 10 dígitos.",
    sendFailed: (office, phone) => `Su solicitud no se envió. Revise su conexión e intente de nuevo. Si sigue pasando, llame a ${callEs(office, phone)}.`,
  },
  footer: (demo) => demo
    ? "Una demostración de Michael Hammill Consulting. Sample Agency, las aseguradoras y los precios son ficticios; las bases vienen de promedios publicados de 2026."
    : "Los precios aquí son aproximados. Un agente con licencia confirma cada precio.",
  notFoundH: "Calculadora no encontrada",
  notFoundP: "Revise el enlace del sitio web de la agencia.",
  frameTitle: "Calculadora de precio de seguro",
  lines: {
    auto: ["Auto", "Autos y camionetas que maneja"], home: ["Casa", "La casa y lo que tiene"],
    renters: ["Inquilinos", "Sus cosas y responsabilidad civil"], life: ["Vida a término", "Seguro de vida por un número de años"],
    gl: ["Responsabilidad civil general", "Lesiones y daños en el trabajo"], wc: ["Compensación laboral", "Obligatorio con empleados"],
    cauto: ["Auto comercial", "Camionetas y vans de trabajo"], event: ["Evento especial", "Bodas, quinceañeras, ferias"],
  },
  factors: {
    driver_age_and_record: "La edad del conductor más joven y el historial pesan más",
    full_coverage: "Cobertura completa agrega colisión y cobertura amplia (robo, incendio y otros daños)",
    dui_sr22: "Un DUI (manejar bajo la influencia) requiere un formulario SR-22 y sube el precio",
    rebuild_cost: "El costo de reconstruir, no el valor de mercado, fija la base",
    brush_wildland: "En California, vivir cerca de monte o zona forestal cuesta más",
    higher_deductible: "Un deducible más alto baja el precio",
    belongings_value: "Sobre todo cuánto valen sus cosas",
    liability: "La responsabilidad civil cubre si alguien se lastima en su casa",
    age_and_tobacco: "La edad y el tabaco pesan más",
    term_length: "Plazos más largos cuestan más al mes",
    medical_exam: "Un examen médico puede cambiar el precio final",
    business_type: "El tipo de trabajo fija la base: contratistas pagan más que oficinas",
    revenue_and_employees: "Ingresos y empleados lo suben",
    bop: "Un paquete para negocio (BOP) agrega su local y equipo",
    payroll_and_work_type: "La nómina y el tipo de trabajo fijan el precio",
    minimum_premium: "Hay una prima anual mínima",
    required_with_employees: "Obligatorio en California con un solo empleado",
    vehicle_size: "El tamaño del vehículo pesa más",
    radius_and_records: "Rutas más largas e historiales lo suben",
    guest_count: "El número de invitados fija la base",
    alcohol: "Servir alcohol agrega responsabilidad por licor",
  },
};

export const COPY: Record<Language, Copy> = { en, es };

export const parseLanguage = (s: unknown): Language => (s === "es" ? "es" : "en");

// Page language for both public pages (the calculator and the tax upload), chosen on the server for each request:
// `?lang=`, then the language cookie the pages set when a language is shown, then the browser's Accept-Language.
// The pages put the result on <html lang> before the first paint (HtmlLang in components/quote/HtmlLang.tsx).

/** The cookie that remembers the visitor's language between visits. Holds "en" or "es" only. */
export const LANG_COOKIE = "agency_lang";

/** "en" or "es" when the value is exactly one of them, else null. */
export const languageOrNull = (s: unknown): Language | null => (s === "en" || s === "es" ? s : null);

/** The first of English or Spanish in an Accept-Language header, by q-value, then order; null when neither is listed. */
export function languageFromAccept(header: string | null | undefined): Language | null {
  if (!header) return null;
  let best: { lang: Language; q: number } | null = null;
  for (const part of header.slice(0, 500).split(",")) {
    const [tag = "", ...params] = part.trim().toLowerCase().split(";");
    const base = tag.trim().split("-")[0];
    if (base !== "en" && base !== "es") continue;
    const qp = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    const q = qp ? Number(qp.slice(2)) : 1;
    if (!Number.isFinite(q) || q <= 0) continue;
    if (!best || q > best.q) best = { lang: base, q };
  }
  return best?.lang ?? null;
}

/** The language a public page shows: the first of query, cookie, stored (a link's language), Accept-Language, else English. */
export function pageLanguage(i: { query?: unknown; cookie?: unknown; stored?: Language | null; accept?: string | null }): Language {
  return languageOrNull(i.query) ?? languageOrNull(i.cookie) ?? i.stored ?? languageFromAccept(i.accept) ?? "en";
}

/** An office phone ready to show: the words on the page and the tel: address it dials. */
export interface OfficePhone {
  display: string;
  href: string;
}

/**
 * The office's phone from its settings, or null when it has none or it is not a phone number. A US number (10 digits,
 * or 11 starting with 1) shows as "(555) 010-0100" and dials +1; anything else with 7 to 15 digits shows as written.
 */
export function officePhone(raw: unknown): OfficePhone | null {
  if (typeof raw !== "string") return null;
  const written = raw.trim().slice(0, 40);
  if (!/^\+?[\d\s().-]+$/.test(written)) return null;
  const plus = written.startsWith("+");
  const digits = written.replace(/\D/g, "");
  const us = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : !plus && digits.length === 10 ? digits : null;
  if (us) return { display: `(${us.slice(0, 3)}) ${us.slice(3, 6)}-${us.slice(6)}`, href: `tel:+1${us}` };
  if (digits.length < 7 || digits.length > 15) return null;
  return { display: written, href: `tel:${plus ? "+" : ""}${digits}` };
}

/** A message split around the office's phone, so a page can render each number as a tel: link. */
export type TextPart = string | { tel: string; text: string };

export function telParts(text: string, phone: OfficePhone | null): TextPart[] {
  if (!phone) return [text];
  const out: TextPart[] = [];
  text.split(phone.display).forEach((piece, i) => {
    if (i > 0) out.push({ tel: phone.href, text: phone.display });
    if (piece) out.push(piece);
  });
  return out;
}

/** Whole-dollar display for estimates (they are rounded to $5 steps on the server). */
export function dollars(cents: number): string {
  if (!Number.isInteger(cents)) throw new Error("cents must be an integer");
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toLocaleString("en-US");
  const rest = abs % 100;
  return `${sign}$${whole}${rest ? `.${String(rest).padStart(2, "0")}` : ""}`;
}
