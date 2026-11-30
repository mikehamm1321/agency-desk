// Words for the demo's sample documents and the "What the tax office sees" panel, English and Spanish. Demo mode only.
// Plain and short, no em dashes, "usted" in Spanish.
import type { Language } from "@agency/core/contracts";
import type { DemoCheck, ReadFlag } from "./demo-view.ts";

export type DemoWhy = "no_key" | "limit" | "live_failed";

export interface DemoCopy {
  sampleTitle: (form: string, from: string) => string;
  sampleSub: (title: string) => string;
  sampleSend: string;
  sampleSending: string;
  panelH: string;
  panelIntro: string;
  steps: readonly string[];
  readingLabel: string;
  liveBadge: string;
  recordedBadge: string;
  liveNote: string;
  recordedNote: Record<DemoWhy, string>;
  found: (form: string, title: string, year: string | null) => string;
  photoAlt: (form: string) => string;
  fieldsH: string;
  blanks: (n: number) => string;
  tinNote: string;
  checked: string;
  agree: string;
  differ: (boxes: string) => string;
  checksH: string;
  checks: Record<DemoCheck, string>;
  passed: string;
  failedCheck: string;
  flag: Record<ReadFlag, string>;
  openDesk: string;
  deskNote: string;
  error: string;
  retry: string;
  manual: string;
  ownFile: string;
}

export const DEMO_COPY: Record<Language, DemoCopy> = {
  en: {
    sampleTitle: (form, from) => `Rosa's ${form} from ${from}`,
    sampleSub: (title) => `${title}, 2026`,
    sampleSend: "Send this document",
    sampleSending: "Sending…",
    panelH: "What the tax office sees",
    panelIntro: "Only in the demo: the office's side of the document you just sent.",
    steps: ["Finding the form on the photo", "First read", "Second read, on its own", "Comparing the reads and running the checks"],
    readingLabel: "Reading the document",
    liveBadge: "Live read by Claude",
    recordedBadge: "Recorded read",
    liveNote: "Claude read this photo just now, twice, each time on its own.",
    recordedNote: {
      no_key: "A saved reply for this sample, not a live read. The live reader is not switched on for this demo.",
      limit: "A saved reply for this sample, not a live read. The demo's live reads are used up for now.",
      live_failed: "A saved reply for this sample, not a live read. The live read did not finish.",
    },
    found: (form, title, year) => `Found: Form ${form}, ${title}${year ? `, ${year}` : ""}`,
    photoAlt: (form) => `The photo of the sample ${form} that was sent`,
    fieldsH: "What the reader found, box by box",
    blanks: (n) => (n === 1 ? "1 box is blank on this form." : `${n} boxes are blank on this form.`),
    tinNote: "Tax ID numbers show only the last four.",
    checked: "Checked",
    agree: "Two independent reads agree on every field",
    differ: (boxes) => `The two reads differ on ${boxes}. A preparer checks these first.`,
    checksH: "Checks run in code",
    checks: {
      format: "Every amount, tax ID and state code is in the right format",
      year: "The tax year is on the form",
      ssTax: "Box 4 is 6.2% of social security wages",
      wageBase: "Social security wages are within the 2026 limit",
      medicareTax: "Box 6 is 1.45% of Medicare wages",
      box1: "Box 1 wages fit the Medicare wages",
      intWithholding: "Tax withheld is not more than the interest",
    },
    passed: "Passed",
    failedCheck: "Did not pass",
    flag: {
      reads_disagree: "The two reads differ",
      unreadable: "Could not read",
      check_failed: "A check did not pass",
      not_parsed: "Not a valid amount or number",
    },
    openDesk: "Open in the tax desk",
    deskNote: "In the tax desk, a preparer checks each read before anything is filed.",
    error: "The reader could not run just now. Try again in a minute.",
    retry: "Try again",
    manual: "The reader could not read this one. A preparer would enter it by hand.",
    ownFile: "In the demo, only the sample documents are read. Your own file was checked and received, then discarded.",
  },
  es: {
    sampleTitle: (form, from) => `El ${form} de Rosa, de ${from}`,
    sampleSub: (title) => `${title}, 2026`,
    sampleSend: "Enviar este documento",
    sampleSending: "Enviando…",
    panelH: "Lo que ve la oficina de impuestos",
    panelIntro: "Solo en la demostración: el lado de la oficina del documento que acaba de enviar.",
    steps: ["Buscando el formulario en la foto", "Primera lectura", "Segunda lectura, por separado", "Comparando las lecturas y revisando"],
    readingLabel: "Leyendo el documento",
    liveBadge: "Leído en vivo por Claude",
    recordedBadge: "Lectura grabada",
    liveNote: "Claude leyó esta foto hace un momento, dos veces y por separado.",
    recordedNote: {
      no_key: "Una respuesta guardada para esta muestra, no una lectura en vivo. El lector en vivo no está activado en esta demostración.",
      limit: "Una respuesta guardada para esta muestra, no una lectura en vivo. Las lecturas en vivo de la demostración se agotaron por ahora.",
      live_failed: "Una respuesta guardada para esta muestra, no una lectura en vivo. La lectura en vivo no terminó.",
    },
    found: (form, title, year) => `Encontrado: Formulario ${form}, ${title}${year ? `, ${year}` : ""}`,
    photoAlt: (form) => `La foto del ${form} de muestra que se envió`,
    fieldsH: "Lo que encontró el lector, casilla por casilla",
    blanks: (n) => (n === 1 ? "1 casilla está en blanco en este formulario." : `${n} casillas están en blanco en este formulario.`),
    tinNote: "Los números de identificación fiscal muestran solo los últimos cuatro dígitos.",
    checked: "Marcada",
    agree: "Las dos lecturas independientes coinciden en todos los campos",
    differ: (boxes) => `Las dos lecturas no coinciden en ${boxes}. Un preparador revisa esto primero.`,
    checksH: "Revisiones hechas por el sistema",
    checks: {
      format: "Cada cantidad, número fiscal y código de estado tiene el formato correcto",
      year: "El año fiscal está en el formulario",
      ssTax: "La casilla 4 es el 6.2% de los sueldos del Seguro Social",
      wageBase: "Los sueldos del Seguro Social están dentro del límite de 2026",
      medicareTax: "La casilla 6 es el 1.45% de los sueldos de Medicare",
      box1: "Los sueldos de la casilla 1 cuadran con los de Medicare",
      intWithholding: "El impuesto retenido no es mayor que los intereses",
    },
    passed: "Correcto",
    failedCheck: "No pasó",
    flag: {
      reads_disagree: "Las dos lecturas no coinciden",
      unreadable: "No se pudo leer",
      check_failed: "Una revisión no pasó",
      not_parsed: "No es una cantidad o número válido",
    },
    openDesk: "Abrir en el escritorio de impuestos",
    deskNote: "En el escritorio de impuestos, un preparador revisa cada lectura antes de presentar nada.",
    error: "El lector no pudo funcionar en este momento. Intente de nuevo en un minuto.",
    retry: "Intentar de nuevo",
    manual: "El lector no pudo leer este documento. Un preparador lo escribiría a mano.",
    ownFile: "En la demostración solo se leen los documentos de muestra. Su archivo se revisó y se recibió, y luego se descartó.",
  },
};
