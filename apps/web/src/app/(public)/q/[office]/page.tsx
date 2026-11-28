// The public calculator for one office: /q/<office>, with ?lang=es, ?type=<line> and ?embed=1 (inside the iframe
// that public/embed/quote.js inserts). Unknown offices get the plain not-found page.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { QuoteCalculator } from "@/components/quote/QuoteCalculator";
import { COPY, parseLanguage } from "@/lib/quote/copy";
import { getQuoteOffice, toPublicOffice } from "@/lib/quote/offices";
import { isQuoteLine } from "@/lib/quote/questions";

type Props = {
  params: Promise<{ office: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const office = getQuoteOffice((await params).office);
  const lang = parseLanguage(one((await searchParams).lang));
  return { title: office ? `${COPY[lang].frameTitle} · ${office.name}` : COPY[lang].notFoundH };
}

export default async function QuotePage({ params, searchParams }: Props) {
  const office = getQuoteOffice((await params).office);
  if (!office) notFound();
  const sp = await searchParams;
  const type = one(sp.type);
  return (
    <QuoteCalculator
      office={toPublicOffice(office)}
      initialLang={parseLanguage(one(sp.lang))}
      initialLine={isQuoteLine(type) ? type : null}
      embed={one(sp.embed) === "1"}
    />
  );
}
