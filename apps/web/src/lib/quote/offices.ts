// Offices the public calculator serves. Only the demo office exists until office settings come from the database;
// any other slug is not found. Rate settings stay on the server: the page gets `PublicOffice` only.
import { OfficeSlug } from "@agency/core/contracts";
import { DEFAULT_RATE_SETTINGS, type RateSettings } from "@agency/core/quote";
import { officePhone } from "./copy.ts";
import type { Words } from "./questions.ts";

export interface PublicOffice {
  slug: string;
  name: string;
  /** demo mode: sample prices, made-up details, nothing is sent */
  demo: boolean;
  /** one short line per carrier, by carrier name, shown under its estimate */
  carrierNotes: Record<string, Words>;
  /** the agency's license number line for the footer; blank until office settings exist */
  licenseLine: string;
  /** the agency's public phone (office settings `phone`), shown as "(555) 010-0100"; null when it has none */
  phone: string | null;
}

export interface QuoteOffice extends PublicOffice {
  settings: RateSettings;
}

const DEMO: QuoteOffice = {
  slug: "demo",
  name: "Sample Agency",
  demo: true,
  carrierNotes: {
    "Carrier A": ["Lowest price, standard service", "Precio más bajo, servicio estándar"],
    "Carrier B": ["Accident forgiveness included", "Incluye perdón de accidentes"],
    "Carrier C": ["Higher limits, 24/7 claims line", "Límites más altos, reclamos 24/7"],
  },
  licenseLine: "",
  // made up: 555-01xx numbers are reserved for fiction
  phone: "(555) 010-0100",
  settings: DEFAULT_RATE_SETTINGS,
};

const OFFICES: ReadonlyMap<string, QuoteOffice> = new Map([[DEMO.slug, DEMO]]);

export function getQuoteOffice(slug: unknown): QuoteOffice | null {
  if (!OfficeSlug.safeParse(slug).success) return null;
  return OFFICES.get(slug as string) ?? null;
}

export function toPublicOffice(o: QuoteOffice): PublicOffice {
  return {
    slug: o.slug, name: o.name, demo: o.demo, carrierNotes: o.carrierNotes, licenseLine: o.licenseLine,
    phone: officePhone(o.phone)?.display ?? null,
  };
}
