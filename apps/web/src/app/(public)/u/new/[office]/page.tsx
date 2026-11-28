// /u/new/<office>: a new client gives name, phone, email and language, and gets a link to send documents through.
// The office confirms the new client before anyone reads those documents (lib/upload/store.ts, THE NEW-CLIENT RULE).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OfficeSlug } from "@agency/core/contracts";
import { NewClientForm } from "@/components/upload/NewClientForm";
import { parseLanguage } from "@/lib/upload/copy";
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
  const lang = (await searchParams).lang;
  return <NewClientForm office={office.slug} officeName={office.name} initialLang={parseLanguage(Array.isArray(lang) ? lang[0] : lang) ?? "en"} />;
}
