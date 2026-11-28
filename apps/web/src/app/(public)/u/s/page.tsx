// /u/s: the client's upload page, for the link in the upload cookie. No cookie, a bad one, a link that stopped
// working or no configured store: the same not-found page as any dead link. The token never reaches the page.
// Language: ?lang=, then the language cookie (the visitor's own last choice), then the link's language.
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { UploadPage, type ClientChecklistItem } from "@/components/upload/UploadPage";
import { LANG_COOKIE, pageLanguage } from "@/lib/quote/copy";
import { tryUploadDeps } from "@/lib/upload/server";
import { UPLOAD_COOKIE } from "@/lib/upload/session";
import { tokenHashOf } from "@/lib/upload/token";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata: Metadata = { title: "Your documents · Sus documentos", referrer: "no-referrer" };

const RECEIVED = new Set(["received", "checked", "handed_off"]);

export default async function UploadSessionPage({ searchParams }: Props) {
  const store = tryUploadDeps()?.store;
  const jar = await cookies();
  const hash = tokenHashOf(jar.get(UPLOAD_COOKIE)?.value);
  const link = store && hash ? await store.resolveLink(hash) : null;
  if (!store || !link) notFound();
  const items: ClientChecklistItem[] = (await store.checklist(link.workItemId))
    .filter((i) => i.status !== "not_needed")
    .map((i) => ({ id: i.id, expected: i.expected, from: i.from, received: RECEIVED.has(i.status) }));
  const q = (await searchParams).lang;
  const lang = pageLanguage({ query: Array.isArray(q) ? q[0] : q, cookie: jar.get(LANG_COOKIE)?.value, stored: link.language });
  return (
    <UploadPage
      officeName={link.officeName}
      officePhone={link.officePhone}
      items={items}
      initialLang={lang}
      awaitingConfirmation={link.awaitingConfirmation}
    />
  );
}
