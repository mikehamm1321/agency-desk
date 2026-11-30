// /u/new/<office>: a new client gives name, phone, email and language, and gets a link to send documents through.
// The office confirms the new client before anyone reads those documents (lib/upload/store.ts, THE NEW-CLIENT RULE).
// Language: ?lang=, then the language cookie, then the browser's Accept-Language (pageLanguage). With AGENCY_DEMO=1 the
// form arrives filled in with the sample client (lib/upload/samples.ts), still editable.
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { OfficeSlug } from "@agency/core/contracts";
import { NewClientForm } from "@/components/upload/NewClientForm";
import { LANG_COOKIE, pageLanguage } from "@/lib/quote/copy";
import { isDemoMode, SAMPLE_CLIENT } from "@/lib/upload/samples";
import { tryUploadDeps } from "@/lib/upload/server";
import { LinkGone } from "@/components/upload/LinkGone";

type Props = {
  params: Promise<{ office: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = { title: "New client · Cliente nuevo" };

export default async function NewClientPage({ params, searchParams }: Props) {
  const store = tryUploadDeps()?.store;
  if (!store) return <LinkGone />;
  const slug = (await params).office;
  const office = OfficeSlug.safeParse(slug).success ? await store.officeBySlug(slug) : null;
  if (!office) notFound();
  const q = (await searchParams).lang;
  const lang = pageLanguage({
    query: Array.isArray(q) ? q[0] : q,
    cookie: (await cookies()).get(LANG_COOKIE)?.value,
    accept: (await headers()).get("accept-language"),
  });
  return <NewClientForm office={office.slug} officeName={office.name} officePhone={office.phone} initialLang={lang} sample={isDemoMode() ? SAMPLE_CLIENT : undefined} />;
}
