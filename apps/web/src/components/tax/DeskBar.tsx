// The desk's top bar: title, the sample role (a stand-in until staff sign-in exists) and the language. Plain forms,
// so it works without JavaScript.
import type { Language, StaffRole } from "@agency/core/contracts";
import { COPY } from "@/lib/tax-desk/copy";
import s from "./tax.module.css";

const ROLES: StaffRole[] = ["preparer", "owner", "front_desk", "agent"];

export function DeskBar({ lang, role, next }: { lang: Language; role: StaffRole; next: string }) {
  const c = COPY[lang];
  return (
    <header className={s.bar}>
      <h1>{c.title}</h1>
      <span className={s.spacer} />
      <form className={s.inline} method="post" action="/desk/tax/api/session">
        <input type="hidden" name="next" value={next} />
        <label htmlFor="desk-role">{c.signedInAs}</label>
        <select id="desk-role" name="role" defaultValue={role} className={s.select} data-testid="role-select">
          {ROLES.map((r) => <option key={r} value={r}>{c.roles[r]}</option>)}
        </select>
        <button type="submit" className={`${s.btn} ${s.quiet}`}>{c.switchRole}</button>
      </form>
      <form className={s.inline} method="post" action="/desk/tax/api/session">
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="lang" value={lang === "en" ? "es" : "en"} />
        <button type="submit" className={`${s.btn} ${s.quiet}`} lang={lang === "en" ? "es" : "en"}>{c.otherLanguage}</button>
      </form>
      <p className={s.sample}>{c.sample}</p>
    </header>
  );
}
