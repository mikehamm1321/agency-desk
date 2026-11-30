// Words for the client upload pages, English and Spanish, in the tone of the legacy client phone view
// (legacy/tax/index.html, T.en and T.es), reviewed in AD-051/AD-052. Plain and short, no em dashes, "usted" in
// Spanish, and "the agency" / "la agencia" (or its name) as the one name for the office.
import type { Language } from "@agency/core/contracts";
import { callEn, callEs } from "../quote/copy.ts";

export type UploadError = "link_gone" | "wrong_type" | "too_large" | "rate_limited" | "bad_request" | "server_error" | "network";

export interface UploadCopy {
  title: string;
  hello: string;
  intro: string;
  privacy: (office: string) => string;
  pending: (office: string) => string;
  checklistH: string;
  checklistEmpty: string;
  needed: string;
  received: string;
  takePhoto: string;
  chooseFile: string;
  hint: string;
  sentH: string;
  sending: string;
  fileLabel: (n: number, pdf: boolean) => string;
  doneNote: string;
  /** demo mode only: the row of sample documents */
  sampleH: string;
  sampleHint: string;
  sampleButton: (form: string) => string;
  /**
   * Every error says what to do next; `office` is the agency's name and `phone` its phone, when it has one. A page
   * shows the phone as a tel: link (components/quote/TelText.tsx).
   */
  errors: Record<UploadError, (office: string, phone?: string | null) => string>;
  goneH: string;
  goneP: string;
  langGroup: string;
  newH: string;
  newP: (office: string) => string;
  required: string;
  name: string;
  phone: string;
  email: string;
  language: string;
  english: string;
  spanish: string;
  continue: string;
  saving: string;
  /** visually hidden word before a field error */
  errorPrefix: string;
  errName: string;
  errPhone: string;
  errEmail: string;
  officeGoneH: string;
  officeGoneP: string;
}

export const COPY: Record<Language, UploadCopy> = {
  en: {
    title: "Your documents",
    hello: "Your documents",
    intro: "Take a photo of each tax form you received, or choose a PDF. One form per photo, with all four corners in view.",
    privacy: (office) => `Your files go only to ${office}. This link is just for you, so please don't share it.`,
    pending: (office) => `${office} will confirm your details before anyone opens your documents.`,
    checklistH: "What the agency asked for",
    checklistEmpty: "The agency has not listed any forms yet. You can still send what you have.",
    needed: "Still needed",
    received: "Received",
    takePhoto: "Take a photo",
    chooseFile: "Choose a file",
    hint: "Photos or PDF files, up to 20 MB each.",
    sentH: "Sent in this visit",
    sending: "Sending…",
    fileLabel: (n, pdf) => (pdf ? `PDF ${n}` : `Photo ${n}`),
    doneNote: "Your tax preparer will check every number before anything is filed. The agency will tell you if it needs anything else.",
    sampleH: "Try a sample document",
    sampleHint: "Made-up forms for the demo. Tap one to send it like a real photo.",
    sampleButton: (form) => `Sample ${form}`,
    errors: {
      link_gone: (office, phone) => `This link no longer works. Ask ${callEn(office, phone)} for a new one.`,
      wrong_type: () => "This file type is not accepted. Send a photo (JPEG, PNG or HEIC) or a PDF.",
      too_large: () => "This file is too large. The limit is 20 MB. Try a smaller photo.",
      rate_limited: () => "Too many files at once. Wait a few minutes and try again.",
      bad_request: (office, phone) => `That file did not send. Try again. If it keeps happening, call ${callEn(office, phone)}.`,
      server_error: (office, phone) => `Something went wrong on our end. Try again in a few minutes. If it keeps happening, call ${callEn(office, phone)}.`,
      network: (office, phone) => `It did not send. Check your connection and try again. If it keeps happening, call ${callEn(office, phone)}.`,
    },
    goneH: "This link no longer works",
    goneP: "Ask the agency that sent it for a new link.",
    langGroup: "Language",
    newH: "New client",
    newP: (office) => `Enter your contact details, then send your tax documents to ${office}. No one opens them until the agency confirms your details.`,
    required: "All fields are required except email.",
    name: "Full name",
    phone: "Phone",
    email: "Email (optional)",
    language: "Preferred language",
    english: "English",
    spanish: "Español",
    continue: "Continue",
    saving: "Saving…",
    errorPrefix: "Error:",
    errName: "Enter your name.",
    errPhone: "Enter a 10-digit phone number, like 831 555 0100.",
    errEmail: "Enter a valid email, or leave it blank.",
    officeGoneH: "Agency not found",
    officeGoneP: "We could not find this agency. Check the link the agency gave you.",
  },
  es: {
    title: "Sus documentos",
    hello: "Sus documentos",
    intro: "Tome una foto de cada formulario de impuestos que recibió, o elija un PDF. Un formulario por foto, con las cuatro esquinas a la vista.",
    privacy: (office) => `Sus archivos van solo a ${office}. Este enlace es solo para usted, así que no lo comparta.`,
    pending: (office) => `${office} confirmará sus datos antes de abrir sus documentos.`,
    checklistH: "Lo que pidió la agencia",
    checklistEmpty: "La agencia todavía no ha indicado formularios. Puede enviar lo que tenga.",
    needed: "Pendiente",
    received: "Recibido",
    takePhoto: "Tomar una foto",
    chooseFile: "Elegir un archivo",
    hint: "Fotos o archivos PDF, de hasta 20 MB cada uno.",
    sentH: "Enviados en esta visita",
    sending: "Enviando…",
    fileLabel: (n, pdf) => (pdf ? `PDF ${n}` : `Foto ${n}`),
    doneNote: "Su preparador de impuestos revisará cada número antes de presentar su declaración. La agencia le avisará si necesita algo más.",
    sampleH: "Pruebe un documento de muestra",
    sampleHint: "Formularios inventados para la demostración. Toque uno para enviarlo como una foto real.",
    sampleButton: (form) => `${form} de muestra`,
    errors: {
      link_gone: (office, phone) => `Este enlace ya no funciona. Pídale uno nuevo a ${callEs(office, phone)}.`,
      wrong_type: () => "No aceptamos este tipo de archivo. Envíe una foto (JPEG, PNG o HEIC) o un PDF.",
      too_large: () => "Este archivo es demasiado grande. El límite es 20 MB. Pruebe con una foto más pequeña.",
      rate_limited: () => "Demasiados archivos a la vez. Espere unos minutos e intente de nuevo.",
      bad_request: (office, phone) => `Ese archivo no se envió. Intente de nuevo. Si sigue pasando, llame a ${callEs(office, phone)}.`,
      server_error: (office, phone) => `Hubo un problema de nuestra parte. Intente de nuevo en unos minutos. Si sigue pasando, llame a ${callEs(office, phone)}.`,
      network: (office, phone) => `No se envió. Revise su conexión e intente de nuevo. Si sigue pasando, llame a ${callEs(office, phone)}.`,
    },
    goneH: "Este enlace ya no funciona",
    goneP: "Pida un enlace nuevo a la agencia que se lo mandó.",
    langGroup: "Idioma",
    newH: "Cliente nuevo",
    newP: (office) => `Escriba sus datos de contacto y luego envíe sus documentos de impuestos a ${office}. Nadie los abre hasta que la agencia confirme sus datos.`,
    required: "Todos los campos son obligatorios, menos el correo electrónico.",
    name: "Nombre completo",
    phone: "Teléfono",
    email: "Correo electrónico (opcional)",
    language: "Idioma preferido",
    english: "English",
    spanish: "Español",
    continue: "Continuar",
    saving: "Guardando…",
    errorPrefix: "Error:",
    errName: "Escriba su nombre.",
    errPhone: "Escriba un teléfono de 10 dígitos, por ejemplo 831 555 0100.",
    errEmail: "Escriba un correo válido o déjelo en blanco.",
    officeGoneH: "Agencia no encontrada",
    officeGoneP: "No encontramos esta agencia. Revise el enlace que le dio la agencia.",
  },
};

/**
 * Plain words for the form codes an office lists (the code stays as is: W-2 stays W-2). Unknown codes get no label.
 * The codes come from the office in English; the client may not know which paper each one is.
 */
const FORM_LABELS: Record<string, readonly [en: string, es: string]> = {
  "W-2": ["wages from your employer", "sueldos de su empleador"],
  "1099-NEC": ["pay for contract work", "pago por trabajo independiente"],
  "1099-MISC": ["other income", "otros ingresos"],
  "1099-K": ["card and app payments", "pagos con tarjeta o aplicaciones"],
  "1099-INT": ["bank interest", "intereses del banco"],
  "1099-DIV": ["dividends", "dividendos"],
  "1099-B": ["sales of stocks or funds", "ventas de acciones o fondos"],
  "1099-G": ["unemployment or a state tax refund", "desempleo o reembolso de impuestos estatales"],
  "1099-R": ["retirement or pension payments", "pagos de jubilación o pensión"],
  "SSA-1099": ["Social Security benefits", "beneficios del Seguro Social"],
  "1098": ["mortgage interest", "intereses de la hipoteca"],
  "1098-E": ["student loan interest", "intereses de préstamo estudiantil"],
  "1098-T": ["college tuition", "colegiatura universitaria"],
  "1095-A": ["health insurance from the marketplace", "seguro médico del mercado de seguros"],
};

const squash = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
const BY_SQUASHED = new Map(Object.entries(FORM_LABELS).map(([k, v]) => [squash(k), v]));

/** The plain label for a form code ("W-2", "w2", "1099 NEC" alike), or null when the code is not a known one. */
export function formLabel(code: string, lang: Language): string | null {
  const words = BY_SQUASHED.get(squash(code));
  return words ? words[lang === "es" ? 1 : 0] : null;
}

const ERRORS = new Set<string>(["link_gone", "wrong_type", "too_large", "rate_limited", "bad_request", "server_error"]);
export function toUploadError(code: unknown): UploadError {
  return typeof code === "string" && ERRORS.has(code) ? (code as UploadError) : "server_error";
}
