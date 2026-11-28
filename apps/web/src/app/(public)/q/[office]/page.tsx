// The public calculator for one office: /q/<office>, with ?lang=es, ?type=<line> and ?embed=1 (inside the iframe
// that public/embed/quote.js inserts). Unknown offices get the plain not-found page. Without ?lang= the language
// comes from the language cookie, then the browser's Accept-Language (pageLanguage).
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { QuoteCalculator } from "@/components/quote/QuoteCalculator";
import { COPY, LANG_COOKIE, pageLanguage } from "@/lib/quote/copy";
import { getQuoteOffice, toPublicOffice } from "@/lib/quote/offices";
import { isQuoteLine } from "@/lib/quote/questions";

type Props = {
  params: Promise<{ office: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function languageFor(sp: Record<string, string | string[] | undefined>) {
  return pageLanguage({
    query: one(sp.lang),
    cookie: (await cookies()).get(LANG_COOKIE)?.value,
    accept: (await headers()).get("accept-language"),
  });
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const office = getQuoteOffice((await params).office);
  const lang = await languageFor(await searchParams);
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
      initialLang={await languageFor(sp)}
      initialLine={isQuoteLine(type) ? type : null}
      embed={one(sp.embed) === "1"}
    />
  );
}
