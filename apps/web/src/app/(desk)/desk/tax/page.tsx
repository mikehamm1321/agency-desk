// /desk/tax: the preparer's Tax documents desk. What came in (waiting for a check, newest first), with filters, and
// who is still missing documents compared with last season. Every staff role sees this list; only owner and
// preparer see who issued each document (it comes from the document itself).
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { DeskBar } from "@/components/tax/DeskBar";
import { DeskSummary } from "@/components/tax/DeskSummary";
import { StatusTag } from "@/components/tax/StatusTag";
import { NotConfigured } from "@/components/tax/NotConfigured";
import s from "@/components/tax/tax.module.css";
import { UploadSource } from "@agency/core/contracts";
import { COPY, officeDay, shortDate, shortTime } from "@/lib/tax-desk/copy";
import { FORM_KEYS, isFormKey } from "@/lib/tax-desk/fields";
import { canOpenValues } from "@/lib/tax-desk/guard";
import { sampleAllowed, sessionFrom, storeFor } from "@/lib/tax-desk/session";
import { deskSummary } from "@/lib/tax-desk/summary";
import type { TodayRow } from "@/lib/tax-desk/types";

export const metadata: Metadata = { title: "Tax documents" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const SHOW = ["waiting", "checked", "all"] as const;
type Show = (typeof SHOW)[number];

function matches(r: TodayRow, show: Show, form: string | null, source: string | null): boolean {
  const st = r.view.status;
  if (show === "waiting" && st !== "needs_check" && st !== "manual" && st !== "uploaded" && st !== "reading") return false;
  if (show === "checked" && st !== "checked") return false;
  if (form && r.view.formType !== form) return false;
  if (source && r.view.source !== source) return false;
  return true;
}

export default async function TaxDeskPage({ searchParams }: Props) {
  // At request time, never at build: AGENCY_DEMO is the running server's setting, not the build's.
  await connection();
  if (!sampleAllowed()) return <NotConfigured />;
  const session = sessionFrom(await cookies());
  const { actor, lang } = session;
  const c = COPY[lang];
  const store = await storeFor(session);
  const [rows, missing] = await Promise.all([store.today(actor), store.missing(actor)]);
  const sp = await searchParams;
  const showRaw = one(sp.show);
  const show: Show = (SHOW as readonly string[]).includes(showRaw ?? "") ? (showRaw as Show) : "waiting";
  const formRaw = one(sp.form) ?? "";
  const form = isFormKey(formRaw) ? formRaw : null;
  const sourceRaw = one(sp.source) ?? "";
  const source = UploadSource.safeParse(sourceRaw).success ? sourceRaw : null;
  const shown = rows.filter((r) => matches(r, show, form, source));
  const nowIso = new Date().toISOString();
  const today = officeDay(nowIso);
  const groups = [
    { key: "today", title: c.cameInToday, rows: shown.filter((r) => officeDay(r.view.createdAt) === today) },
    { key: "earlier", title: c.earlier, rows: shown.filter((r) => officeDay(r.view.createdAt) !== today) },
  ].filter((g) => g.rows.length > 0);
  const values = canOpenValues(actor.role);
  const query = new URLSearchParams({ ...(show !== "waiting" ? { show } : {}), ...(form ? { form } : {}), ...(source ? { source } : {}) }).toString();

  return (
    <main className={s.page} lang={lang}>
      <DeskBar lang={lang} role={actor.role} next={`/desk/tax${query ? `?${query}` : ""}`} />
      {/* For the Office Desk home: status only, the same for every role, from the whole list (not the filters). */}
      <DeskSummary items={deskSummary(rows, missing, nowIso)} />

      <section className={s.section} aria-labelledby="today-h">
        <h2 id="today-h">{c.todayH}</h2>
        <p className={s.sub}>{c.todaySub}</p>
        <form className={s.filters} method="get" action="/desk/tax">
          <label>{c.filterStatus}
            <select name="show" defaultValue={show} className={s.select}>
              <option value="waiting">{c.filterWaiting}</option>
              <option value="checked">{c.filterChecked}</option>
              <option value="all">{c.filterAll}</option>
            </select>
          </label>
          <label>{c.filterForm}
            <select name="form" defaultValue={form ?? ""} className={s.select}>
              <option value="">{c.anyForm}</option>
              {FORM_KEYS.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>
          <label>{c.filterSource}
            <select name="source" defaultValue={source ?? ""} className={s.select}>
              <option value="">{c.anySource}</option>
              {UploadSource.options.map((x) => <option key={x} value={x}>{c.source[x]}</option>)}
            </select>
          </label>
          <button type="submit" className={`${s.btn} ${s.quiet}`}>{c.apply}</button>
        </form>
        {groups.length === 0 ? <p className={s.muted} data-testid="none-waiting">{c.noneWaiting}</p> : (
          <div className={s.tableWrap}>
            <table className={s.table} data-testid="today">
              <thead>
                <tr>
                  <th>{c.colReceived}</th><th>{c.colClient}</th><th>{c.colForm}</th>{values && <th>{c.colFrom}</th>}
                  <th>{c.colStatus}</th><th>{c.colFlags}</th><th>{c.colSource}</th><th><span className="sr-only">{c.open}</span></th>
                </tr>
              </thead>
              {groups.map((g) => (
                <tbody key={g.key}>
                  <tr className={s.groupRow}><td colSpan={values ? 8 : 7}>{g.title}</td></tr>
                  {g.rows.map((r) => (
                    <tr key={r.view.id} data-testid="today-row" data-id={r.view.id} data-status={r.view.status}>
                      <td className={s.nowrap}>{g.key === "today" ? shortTime(r.view.createdAt) : c.receivedAt(shortDate(lang, r.view.createdAt), shortTime(r.view.createdAt))}</td>
                      <td>{r.client.label}</td>
                      <td className={s.nowrap}>{r.view.formType ?? <span className={s.muted}>{c.unknownForm}</span>}</td>
                      {values && <td>{r.view.issuer ?? ""}</td>}
                      <td><StatusTag status={r.view.status} lang={lang} /></td>
                      <td className={s.nowrap}>{c.flags(r.openFlags)}</td>
                      <td>{c.source[r.view.source]}</td>
                      <td><Link className={`${s.btn} ${s.quiet} ${s.small}`} href={`/desk/tax/doc/${r.view.id}`}>{c.open}</Link></td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </section>

      <section className={s.section} aria-labelledby="missing-h">
        <h2 id="missing-h">{c.missingH}</h2>
        <p className={s.sub}>{c.missingSub}</p>
        {missing.length === 0 ? <p className={s.muted}>{c.noneMissing}</p> : (
          <div className={s.tableWrap}>
            <table className={s.table} data-testid="missing">
              <thead><tr><th>{c.colClient}</th><th>{c.colMissing}</th><th>{c.colLink}</th></tr></thead>
              <tbody>
                {missing.map((m) => (
                  <tr key={m.client.id} data-testid="missing-row" data-client={m.client.id}>
                    <td>{m.client.label}</td>
                    <td>
                      {m.missing.length === 0 ? "" : (
                        <ul className={s.list}>
                          {m.missing.map((x, i) => (
                            <li key={i}>{x.expected}{x.from ? ` · ${x.from}` : ""}{x.lastSeason ? <span className={s.muted}> ({c.lastSeason})</span> : null}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td>
                      {m.link === null ? <span className={s.muted}>{c.linkNone}</span>
                        : m.linkUnused ? <span className={`${s.tag} ${s.tagWarn}`} data-testid="link-unused">{c.linkUnused(shortDate(lang, m.link.sentAt))}</span>
                          : c.linkUsed(m.link.uses)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
