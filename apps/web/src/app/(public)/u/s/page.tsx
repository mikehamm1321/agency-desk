// /u/s: the client's upload page, for the link in the upload cookie. No cookie, a bad one, a link that stopped
// working or no configured store: the same not-found page as any dead link. The token never reaches the page.
// Language: ?lang=, then the language cookie (the visitor's own last choice), then the link's language. In demo mode
// the link may be a signed token and the ticks cookie adds what this browser sent (lib/upload/demo.ts); with
// AGENCY_DEMO=1 the page also offers the sample documents (lib/upload/samples.ts).
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { UploadPage, type ClientChecklistItem } from "@/components/upload/UploadPage";
import { LANG_COOKIE, pageLanguage } from "@/lib/quote/copy";
import { GOT_COOKIE } from "@/lib/upload/demo";
import { isDemoMode } from "@/lib/upload/samples";
import { visitorView } from "@/lib/upload/handler";
import { tryUploadDeps } from "@/lib/upload/server";
import { UPLOAD_COOKIE } from "@/lib/upload/session";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata: Metadata = { title: "Your documents · Sus documentos", referrer: "no-referrer" };

export default async function UploadSessionPage({ searchParams }: Props) {
  const deps = tryUploadDeps();
  const jar = await cookies();
  const view = deps ? await visitorView(deps, jar.get(UPLOAD_COOKIE)?.value, jar.get(GOT_COOKIE)?.value) : null;
  if (!view) notFound();
  const { link } = view;
  const items: ClientChecklistItem[] = view.items
    .filter((i) => i.status !== "not_needed")
    .map((i) => ({ id: i.id, expected: i.expected, from: i.from, received: i.received }));
  const q = (await searchParams).lang;
  const lang = pageLanguage({ query: Array.isArray(q) ? q[0] : q, cookie: jar.get(LANG_COOKIE)?.value, stored: link.language });
  return (
    <UploadPage
      officeName={link.officeName}
      officePhone={link.officePhone}
      items={items}
      initialLang={lang}
      awaitingConfirmation={link.awaitingConfirmation}
      samples={isDemoMode()}
    />
  );
}
