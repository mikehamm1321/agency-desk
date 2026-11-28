// /u/s: the client's upload page, for the link in the upload cookie. No cookie, a bad one, a link that stopped
// working or no configured store: the same not-found page as any dead link. The token never reaches the page.
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { UploadPage, type ClientChecklistItem } from "@/components/upload/UploadPage";
import { parseLanguage } from "@/lib/upload/copy";
import { tryUploadDeps } from "@/lib/upload/server";
import { UPLOAD_COOKIE } from "@/lib/upload/session";
import { tokenHashOf } from "@/lib/upload/token";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata: Metadata = { title: "Your documents · Sus documentos", referrer: "no-referrer" };

const RECEIVED = new Set(["received", "checked", "handed_off"]);

export default async function UploadSessionPage({ searchParams }: Props) {
  const store = tryUploadDeps()?.store;
  const hash = tokenHashOf((await cookies()).get(UPLOAD_COOKIE)?.value);
  const link = store && hash ? await store.resolveLink(hash) : null;
  if (!store || !link) notFound();
  const items: ClientChecklistItem[] = (await store.checklist(link.workItemId))
    .filter((i) => i.status !== "not_needed")
    .map((i) => ({ id: i.id, expected: i.expected, from: i.from, received: RECEIVED.has(i.status) }));
  const lang = (await searchParams).lang;
  return (
    <UploadPage
      officeName={link.officeName}
      items={items}
      initialLang={parseLanguage(Array.isArray(lang) ? lang[0] : lang) ?? link.language}
      awaitingConfirmation={link.awaitingConfirmation}
    />
  );
}
