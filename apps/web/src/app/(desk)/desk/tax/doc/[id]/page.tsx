// /desk/tax/doc/<id>: one document. Owner and preparer get the check screen (photo beside the values, flags first,
// the tick, the hand-off). Every other role gets its status and the client's checklist: no values, no photo.
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Checklist } from "@/components/tax/Checklist";
import { DeskBar } from "@/components/tax/DeskBar";
import { DocumentCheck } from "@/components/tax/DocumentCheck";
import { StatusTag } from "@/components/tax/StatusTag";
import { NotConfigured } from "@/components/tax/NotConfigured";
import s from "@/components/tax/tax.module.css";
import { COPY, shortDate, shortTime } from "@/lib/tax-desk/copy";
import { canOpenValues } from "@/lib/tax-desk/guard";
import { sampleAllowed, sessionFrom, storeFor } from "@/lib/tax-desk/session";

export const metadata: Metadata = { title: "Tax document" };

type Props = { params: Promise<{ id: string }> };

export default async function TaxDocumentPage({ params }: Props) {
  // At request time, never at build: AGENCY_DEMO is the running server's setting, not the build's.
  await connection();
  if (!sampleAllowed()) return <NotConfigured />;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const session = sessionFrom(await cookies());
  const { actor, lang } = session;
  const c = COPY[lang];
  const store = await storeFor(session);
  const next = `/desk/tax/doc/${id}`;

  if (canOpenValues(actor.role)) {
    const detail = await store.document(actor, id);
    if (!detail) notFound();
    return (
      <main className={s.page} lang={lang}>
        <DeskBar lang={lang} role={actor.role} next={next} />
        <Link className={s.back} href="/desk/tax">{c.back}</Link>
        <DocumentCheck initial={detail} lang={lang} />
      </main>
    );
  }

  const row = await store.status(actor, id);
  if (!row) notFound();
  const checklist = await store.checklist(actor, row.client.id);
  return (
    <main className={s.page} lang={lang}>
      <DeskBar lang={lang} role={actor.role} next={next} />
      <Link className={s.back} href="/desk/tax">{c.back}</Link>
      <section className={`${s.panel} ${s.section}`} data-testid="status-only">
        <h2>{row.client.label} · {row.view.formType ?? c.unknownForm}</h2>
        <p className={s.summary}><StatusTag status={row.view.status} lang={lang} /> {c.flags(row.openFlags)}</p>
        <p className={s.sub}>{c.colReceived}: {c.receivedAt(shortDate(lang, row.view.createdAt), shortTime(row.view.createdAt))} · {c.source[row.view.source]}</p>
        <p className={s.note}>{c.statusOnly}</p>
        <h3>{c.checklistH}</h3>
        <Checklist items={checklist} lang={lang} />
      </section>
    </main>
  );
}
