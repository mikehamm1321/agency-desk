// Calculator copy in English and Spanish, from the legacy demo's `T.en` and `T.es`. Every price is a ballpark an
// agent confirms: never call it a quote, an offer or coverage. Demo-only lines say nothing is sent.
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
  changeType: string;
  estLabel: (demo: boolean, line: string) => string;
  agentConfirms: string;
  perMonth: string;
  perYear: string;
  perEvent: (days: number) => string;
  compare: (demo: boolean) => string;
  lowest: string;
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
  };
  footer: (demo: boolean) => string;
  notFoundH: string;
  notFoundP: string;
  frameTitle: string;
  lines: Record<QuoteLine, readonly [string, string]>;
  factors: Record<QuoteFactor, string>;
}

const en: Copy = {
  demoBanner: "Demo with sample prices. Use made-up details. Nothing is sent or saved, and no coverage is created.",
  tagline: "Ballpark price calculator",
  h1: "Get a ballpark price in a minute.",
  lede: (demo) => demo
    ? "Pick a type of insurance, answer a few questions, and see a sample estimate from three carriers side by side. Then send it to the agency, and an agent confirms the real price."
    : "Pick a type of insurance, answer a few questions, and see a ballpark estimate from several carriers side by side. Then send it to the agency, and an agent confirms the real price.",
  steps: ["Type", "A few questions", "Estimate", "Sent"],
  typeH: "What would you like to insure?",
  typeSub: "Pick one to start. You can come back for another.",
  personal: "For you and your family",
  business: "For your business",
  infoSub: (demo) => demo ? "These are the questions an agent asks first. Estimates use sample rates." : "These are the questions an agent asks first.",
  zip: "ZIP code",
  zipHint: (demo) => demo ? "Used to show where you are; sample rates don't change by ZIP." : "Helps the agent check prices for your area.",
  seeEstimate: "See my estimate",
  loading: "Working it out...",
  changeType: "Change type",
  estLabel: (demo, line) => `${demo ? "Sample ballpark" : "Ballpark estimate"} · ${line}`,
  agentConfirms: "An agent confirms the real price.",
  perMonth: "a month",
  perYear: "a year",
  perEvent: (d) => (d > 1 ? `for ${d} days` : "for one day"),
  compare: (demo) => (demo ? "Three sample carriers" : "Carriers side by side"),
  lowest: "Lowest",
  disclaimer: (demo) => demo
    ? "A sample estimate for a demo, not a quote or an offer of coverage. Real prices come from the carriers through a licensed agent, after they confirm your details."
    : "A ballpark estimate, not a quote or an offer of coverage. Real prices come from the carriers through a licensed agent, after they confirm your details.",
  whyH: "What moves this price",
  request: "Send to an agent",
  changeAnswers: "Change answers",
  contactH: "Where should the agent reach you?",
  contactSub: (demo) => (demo ? "Use made-up details: this demo sends nothing." : "An agent calls or texts you with the real price."),
  name: "Name",
  phone: "Phone",
  bestH: "Best time to call",
  best: { am: "Morning", pm: "Afternoon", text: "Text me" },
  send: "Send request",
  sending: "Sending...",
  back: "Back",
  doneH: (office) => `Request sent to ${office}`,
  doneP: (demo) => demo
    ? "An agent checks the details, gets the real prices from the carriers and calls you back. Nothing was actually sent in this demo."
    : "An agent checks the details, gets the real prices from the carriers and calls you back.",
  ticketH: "What the agency receives",
  deskP: "On the agency side, the request lands in the Office Desk with everything needed to price it, next to renewals and carrier replies.",
  again: "Start another estimate",
  tk: { type: "Type", est: "Estimate", carrier: "Chosen", name: "Name", phone: "Phone", best: "Call", answers: "Answers" },
  errors: {
    fix: "Check the answers marked below.",
    zip: "Enter a 5-digit ZIP code.",
    range: (min, max, step) => `Enter a whole number from ${min} to ${max}${step > 1 ? `, in steps of ${step}` : ""}.`,
    choice: "Pick one.",
    network: "Could not get an estimate. Check your connection and try again.",
    name: "Enter your name.",
    phone: "Enter a 10-digit phone number.",
  },
  footer: (demo) => demo
    ? "A demo by Michael Hammill Consulting. Sample Agency, the carriers and the prices are made up; baselines come from published 2026 averages."
    : "Estimates are ballparks. A licensed agent confirms every price.",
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
    full_coverage: "Full coverage adds collision and comprehensive",
    dui_sr22: "A DUI needs an SR-22 filing, which raises the price",
    rebuild_cost: "Cost to rebuild, not the market price, sets the base",
    brush_wildland: "Homes near brush or wildland cost more in California",
    higher_deductible: "A higher deductible lowers the price",
    belongings_value: "Mostly how much your things are worth",
    liability: "Liability covers someone hurt in your home",
    age_and_tobacco: "Age and tobacco matter most",
    term_length: "Longer terms cost more each month",
    medical_exam: "A medical exam can change the final price",
    business_type: "Type of work sets the base: contractors pay more than offices",
    revenue_and_employees: "Revenue and employees raise it",
    bop: "A BOP adds your building and equipment",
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
    ? "Elija un tipo de seguro, conteste unas preguntas y vea un estimado de muestra de tres aseguradoras lado a lado. Luego envíelo a la agencia y un agente confirma el precio real."
    : "Elija un tipo de seguro, conteste unas preguntas y vea un estimado aproximado de varias aseguradoras lado a lado. Luego envíelo a la agencia y un agente confirma el precio real.",
  steps: ["Tipo", "Unas preguntas", "Estimado", "Enviado"],
  typeH: "¿Qué desea asegurar?",
  typeSub: "Elija uno para empezar. Puede regresar por otro.",
  personal: "Para usted y su familia",
  business: "Para su negocio",
  infoSub: (demo) => demo ? "Son las preguntas que un agente hace primero. Los estimados usan tarifas de muestra." : "Son las preguntas que un agente hace primero.",
  zip: "Código postal",
  zipHint: (demo) => demo ? "Solo muestra dónde está; las tarifas de muestra no cambian por código postal." : "Ayuda al agente a revisar precios para su zona.",
  seeEstimate: "Ver mi estimado",
  loading: "Calculando...",
  changeType: "Cambiar tipo",
  estLabel: (demo, line) => `${demo ? "Estimado aproximado de muestra" : "Estimado aproximado"} · ${line}`,
  agentConfirms: "Un agente confirma el precio real.",
  perMonth: "al mes",
  perYear: "al año",
  perEvent: (d) => (d > 1 ? `por ${d} días` : "por un día"),
  compare: (demo) => (demo ? "Tres aseguradoras de muestra" : "Aseguradoras lado a lado"),
  lowest: "Más bajo",
  disclaimer: (demo) => demo
    ? "Un estimado de muestra para una demostración, no una cotización ni una oferta de cobertura. Los precios reales vienen de las aseguradoras a través de un agente con licencia, después de confirmar sus datos."
    : "Un estimado aproximado, no una cotización ni una oferta de cobertura. Los precios reales vienen de las aseguradoras a través de un agente con licencia, después de confirmar sus datos.",
  whyH: "Qué mueve este precio",
  request: "Enviar a un agente",
  changeAnswers: "Cambiar respuestas",
  contactH: "¿Dónde le contacta el agente?",
  contactSub: (demo) => (demo ? "Use datos ficticios: esta demostración no envía nada." : "Un agente le llama o le manda texto con el precio real."),
  name: "Nombre",
  phone: "Teléfono",
  bestH: "Mejor hora para llamar",
  best: { am: "Mañana", pm: "Tarde", text: "Mándeme texto" },
  send: "Enviar solicitud",
  sending: "Enviando...",
  back: "Atrás",
  doneH: (office) => `Solicitud enviada a ${office}`,
  doneP: (demo) => demo
    ? "Un agente revisa los datos, obtiene los precios reales de las aseguradoras y le llama. En esta demostración no se envió nada."
    : "Un agente revisa los datos, obtiene los precios reales de las aseguradoras y le llama.",
  ticketH: "Lo que recibe la agencia",
  deskP: "Del lado de la agencia, la solicitud llega al Office Desk con todo lo necesario para dar el precio, junto a renovaciones y respuestas de aseguradoras.",
  again: "Hacer otro estimado",
  tk: { type: "Tipo", est: "Estimado", carrier: "Elegida", name: "Nombre", phone: "Teléfono", best: "Llamar", answers: "Respuestas" },
  errors: {
    fix: "Revise las respuestas marcadas abajo.",
    zip: "Escriba un código postal de 5 dígitos.",
    range: (min, max, step) => `Escriba un número entero de ${min} a ${max}${step > 1 ? `, de ${step} en ${step}` : ""}.`,
    choice: "Elija una opción.",
    network: "No se pudo obtener un estimado. Revise su conexión e intente de nuevo.",
    name: "Escriba su nombre.",
    phone: "Escriba un teléfono de 10 dígitos.",
  },
  footer: (demo) => demo
    ? "Una demostración de Michael Hammill Consulting. Sample Agency, las aseguradoras y los precios son ficticios; las bases vienen de promedios publicados de 2026."
    : "Los estimados son aproximados. Un agente con licencia confirma cada precio.",
  notFoundH: "Calculadora no encontrada",
  notFoundP: "Revise el enlace del sitio web de la agencia.",
  frameTitle: "Calculadora de precio de seguro",
  lines: {
    auto: ["Auto", "Autos y camionetas que maneja"], home: ["Casa", "La casa y lo que tiene"],
    renters: ["Inquilinos", "Sus cosas y responsabilidad"], life: ["Vida", "Vida a plazo para su familia"],
    gl: ["Responsabilidad general", "Lesiones y daños en el trabajo"], wc: ["Compensación laboral", "Obligatorio con empleados"],
    cauto: ["Auto comercial", "Camionetas y vans de trabajo"], event: ["Evento especial", "Bodas, quinceañeras, ferias"],
  },
  factors: {
    driver_age_and_record: "La edad del conductor más joven y el historial pesan más",
    full_coverage: "Cobertura completa agrega choque y daños",
    dui_sr22: "Un DUI requiere SR-22, lo que sube el precio",
    rebuild_cost: "El costo de reconstruir, no el valor de mercado, fija la base",
    brush_wildland: "En California, cerca de maleza cuesta más",
    higher_deductible: "Un deducible más alto baja el precio",
    belongings_value: "Sobre todo cuánto valen sus cosas",
    liability: "La responsabilidad cubre si alguien se lastima en su casa",
    age_and_tobacco: "La edad y el tabaco pesan más",
    term_length: "Plazos más largos cuestan más al mes",
    medical_exam: "Un examen médico puede cambiar el precio final",
    business_type: "El tipo de trabajo fija la base: contratistas pagan más que oficinas",
    revenue_and_employees: "Ingresos y empleados lo suben",
    bop: "Un BOP agrega su local y equipo",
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

/** Whole-dollar display for estimates (they are rounded to $5 steps on the server). */
export function dollars(cents: number): string {
  if (!Number.isInteger(cents)) throw new Error("cents must be an integer");
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toLocaleString("en-US");
  const rest = abs % 100;
  return `${sign}$${whole}${rest ? `.${String(rest).padStart(2, "0")}` : ""}`;
}
