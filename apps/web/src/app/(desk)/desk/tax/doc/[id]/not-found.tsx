// A document that is not here: entered in CrossLink and deleted, expired, or never existed.
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { NotConfigured } from "@/components/tax/NotConfigured";
import s from "@/components/tax/tax.module.css";
import { COPY } from "@/lib/tax-desk/copy";
import { sampleAllowed, sessionFrom } from "@/lib/tax-desk/session";

export default async function DocumentNotFound() {
  // At request time, never at build: AGENCY_DEMO is the running server's setting, not the build's.
  await connection();
  if (!sampleAllowed()) return <NotConfigured />;
  const { lang } = sessionFrom(await cookies());
  const c = COPY[lang];
  return (
    <main className={s.page} lang={lang}>
      <section className={`${s.panel} ${s.section}`} data-testid="gone">
        <h2>{c.goneH}</h2>
        <p className={s.sub}>{c.goneSub}</p>
        <Link className={s.back} href="/desk/tax">{c.back}</Link>
      </section>
    </main>
  );
}
