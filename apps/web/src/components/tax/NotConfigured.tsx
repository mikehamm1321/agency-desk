// Every desk page on a server where staff sign-in is not set up (and the sample may not run): a plain notice.
import { NOT_CONFIGURED } from "@/lib/tax-desk/copy";
import s from "./tax.module.css";

export function NotConfigured() {
  return (
    <main className={s.page}>
      <section className={`${s.panel} ${s.section}`} data-testid="not-configured">
        <h1>{NOT_CONFIGURED.en.h}</h1>
        <p className={s.sub}>{NOT_CONFIGURED.en.p}</p>
        <h2 lang="es">{NOT_CONFIGURED.es.h}</h2>
        <p className={s.sub} lang="es">{NOT_CONFIGURED.es.p}</p>
      </section>
    </main>
  );
}
