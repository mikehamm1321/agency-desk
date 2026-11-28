// Words for the client upload pages, English and Spanish, in the tone of the legacy client phone view
// (legacy/tax/index.html, T.en and T.es). Plain and short, no em dashes.
import type { Language } from "@agency/core/contracts";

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
  errors: Record<UploadError, string>;
  goneH: string;
  goneP: string;
  langGroup: string;
  newH: string;
  newP: (office: string) => string;
  name: string;
  phone: string;
  email: string;
  language: string;
  english: string;
  spanish: string;
  continue: string;
  saving: string;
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
    intro: "Take a photo of each tax form you received, or choose a PDF. One form per photo.",
    privacy: (office) => `Your files go only to ${office}. This link is just for you, so please don't share it.`,
    pending: (office) => `${office} will confirm your details before anyone opens your documents.`,
    checklistH: "What your office asked for",
    checklistEmpty: "Your office has not listed any forms yet. You can still send what you have.",
    needed: "Still needed",
    received: "Received",
    takePhoto: "Take a photo",
    chooseFile: "Choose a file",
    hint: "Photos (JPEG, PNG or HEIC) or PDF, up to 20 MB each.",
    sentH: "Sent today",
    sending: "Sending…",
    fileLabel: (n, pdf) => (pdf ? `PDF ${n}` : `Photo ${n}`),
    doneNote: "Your preparer will check every number before anything is filed. You don't need to bring these forms in.",
    errors: {
      link_gone: "This link no longer works. Ask your tax office for a new one.",
      wrong_type: "This file type is not accepted. Send a photo (JPEG, PNG or HEIC) or a PDF.",
      too_large: "This file is too large. The limit is 20 MB. Try a smaller photo.",
      rate_limited: "Too many files at once. Wait a few minutes and try again.",
      bad_request: "That file did not send. Try again.",
      server_error: "Something went wrong on our side. Try again in a few minutes.",
      network: "It did not send. Check your connection and try again.",
    },
    goneH: "This link no longer works",
    goneP: "This link no longer works. Ask your tax office for a new one.",
    langGroup: "Language",
    newH: "New client",
    newP: (office) => `Tell ${office} who you are, then send your tax documents. Nobody opens them until the office confirms your details.`,
    name: "Full name",
    phone: "Phone",
    email: "Email (optional)",
    language: "Preferred language",
    english: "English",
    spanish: "Español",
    continue: "Continue",
    saving: "Saving…",
    errName: "Enter your name.",
    errPhone: "Enter a 10-digit phone number.",
    errEmail: "Enter a valid email, or leave it blank.",
    officeGoneH: "Office not found",
    officeGoneP: "We could not find this tax office. Check the link with your office.",
  },
  es: {
    title: "Sus documentos",
    hello: "Sus documentos",
    intro: "Tome una foto de cada formulario de impuestos que recibió, o elija un PDF. Un formulario por foto.",
    privacy: (office) => `Sus archivos van solo a ${office}. Este enlace es solo para usted, así que no lo comparta.`,
    pending: (office) => `${office} confirmará sus datos antes de abrir sus documentos.`,
    checklistH: "Lo que pidió su oficina",
    checklistEmpty: "Su oficina todavía no ha indicado formularios. Puede enviar lo que tenga.",
    needed: "Falta",
    received: "Recibido",
    takePhoto: "Tomar una foto",
    chooseFile: "Elegir un archivo",
    hint: "Fotos (JPEG, PNG o HEIC) o PDF, hasta 20 MB cada uno.",
    sentH: "Enviados hoy",
    sending: "Enviando…",
    fileLabel: (n, pdf) => (pdf ? `PDF ${n}` : `Foto ${n}`),
    doneNote: "Su preparador revisará los números antes de presentar nada. No necesita traer estos formularios.",
    errors: {
      link_gone: "Este enlace ya no funciona. Pida uno nuevo a su oficina de impuestos.",
      wrong_type: "No aceptamos este tipo de archivo. Envíe una foto (JPEG, PNG o HEIC) o un PDF.",
      too_large: "Este archivo es demasiado grande. El límite es 20 MB. Pruebe con una foto más pequeña.",
      rate_limited: "Demasiados archivos a la vez. Espere unos minutos e intente de nuevo.",
      bad_request: "Ese archivo no se envió. Intente de nuevo.",
      server_error: "Algo falló de nuestro lado. Intente de nuevo en unos minutos.",
      network: "No se envió. Revise su conexión e intente de nuevo.",
    },
    goneH: "Este enlace ya no funciona",
    goneP: "Este enlace ya no funciona. Pida uno nuevo a su oficina de impuestos.",
    langGroup: "Idioma",
    newH: "Cliente nuevo",
    newP: (office) => `Díganos quién es y luego envíe sus documentos de impuestos a ${office}. Nadie los abre hasta que la oficina confirme sus datos.`,
    name: "Nombre completo",
    phone: "Teléfono",
    email: "Correo electrónico (opcional)",
    language: "Idioma preferido",
    english: "English",
    spanish: "Español",
    continue: "Continuar",
    saving: "Guardando…",
    errName: "Escriba su nombre.",
    errPhone: "Escriba un teléfono de 10 dígitos.",
    errEmail: "Escriba un correo válido o déjelo en blanco.",
    officeGoneH: "Oficina no encontrada",
    officeGoneP: "No encontramos esta oficina de impuestos. Revise el enlace con su oficina.",
  },
};

export function parseLanguage(v: unknown): Language | null {
  return v === "en" || v === "es" ? v : null;
}

const ERRORS = new Set<string>(["link_gone", "wrong_type", "too_large", "rate_limited", "bad_request", "server_error"]);
export function toUploadError(code: unknown): UploadError {
  return typeof code === "string" && ERRORS.has(code) ? (code as UploadError) : "server_error";
}
