"use client";
// The check step: the document beside what the reader found, flagged fields first with the reason in plain words.
// Every flagged field must be confirmed or corrected before "Checked against the document" can be ticked; every save
// goes to the server, which re-runs the code checks. Then the hand-off: the data sheet and "Mark as entered in
// CrossLink", which deletes the document. Tax IDs arrive masked; "Show" asks the server for one field (logged).
import Link from "next/link";
import { useMemo, useState } from "react";
import { FORM_SPECS, type ChecklistItem, type Language } from "@agency/core/contracts";
import { COPY, reasonText, shortDate } from "@/lib/tax-desk/copy";
import { FORM_KEYS, takesBoolean, type FormKey, type Value } from "@/lib/tax-desk/fields";
import type { DocumentDetail, FieldChange, FieldState, HandoffResult } from "@/lib/tax-desk/types";
import { Checklist } from "./Checklist";
import { PhotoViewer } from "./PhotoViewer";
import { StatusTag } from "./StatusTag";
import s from "./tax.module.css";

class ApiError extends Error {}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({ error: "server_error" }))) as T & { error?: string };
  if (!res.ok) throw new ApiError(data.error ?? "server_error");
  return data;
}

const flaggedPaths = (d: DocumentDetail) => (d.fields ?? []).filter((f) => f.flags.length > 0).map((f) => f.path);

export function DocumentCheck({ initial, lang }: { initial: DocumentDetail; lang: Language }) {
  const c = COPY[lang];
  const [detail, setDetail] = useState(initial);
  const [drafts, setDrafts] = useState<Record<string, Value>>({});
  const [revealed, setRevealed] = useState<Record<string, string | null>>({});
  // Once a field is flagged it stays in "Check these first", resolved or not, so nothing jumps around while checking.
  const [flagged, setFlagged] = useState<string[]>(() => flaggedPaths(initial));
  const [pendingRow, setPendingRow] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<HandoffResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [ticking, setTicking] = useState(false);
  const [formChoice, setFormChoice] = useState<FormKey>("W-2");

  const id = detail.view.id;
  const api = `/desk/tax/api/doc/${id}`;
  const checked = detail.view.status === "checked";
  const manual = detail.view.status === "manual" || (checked && detail.manualReason !== null);
  const formType = detail.view.formType;
  const spec = formType && formType !== "OTHER" ? FORM_SPECS[formType] : null;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "server_error");
    } finally {
      setBusy(false);
    }
  };

  const take = (next: DocumentDetail) => {
    setDetail(next);
    setFlagged((old) => [...new Set([...old, ...flaggedPaths(next)])]);
  };

  const fields = useMemo(() => {
    const list = [...(detail.fields ?? [])];
    // A row being added: its fields come from the spec, blank, until the first value is saved.
    for (const [group, row] of Object.entries(pendingRow)) {
      if (list.some((f) => f.section === group && f.row === row)) continue;
      const g = spec?.groups.find((x) => x.key === group);
      for (const b of g?.boxes ?? []) {
        list.push({ path: `${group}.${row}.${b.key}`, kind: b.kind, label: b.label, box: b.box, section: group, row, value: b.kind === "checkbox" ? false : null, masked: false, flags: [], open: [], resolved: [], resolution: null });
      }
    }
    return list;
  }, [detail.fields, pendingRow, spec]);

  const base = (f: FieldState): Value => (f.masked ? (revealed[f.path] ?? null) : f.value);
  const dirty = (f: FieldState) => f.path in drafts && (drafts[f.path] ?? null) !== (takesBoolean(f.kind) ? base(f) === true : (base(f) ?? ""));
  const anyDirty = fields.some(dirty);

  const save = (changes: FieldChange[]) => run(async () => {
    const next = await post<DocumentDetail>(`${api}/corrections`, { changes });
    for (const ch of changes) {
      if ("value" in ch && typeof ch.value === "string" && revealed[ch.path] !== undefined) setRevealed((r) => ({ ...r, [ch.path]: ch.value as string }));
    }
    setDrafts((d) => {
      const out = { ...d };
      for (const ch of changes) delete out[ch.path];
      return out;
    });
    setPendingRow((p) => {
      const out = { ...p };
      for (const ch of changes) {
        const [g, r] = ch.path.split(".");
        if (g && out[g] !== undefined && Number(r) === out[g]) delete out[g];
      }
      return out;
    });
    take(next);
  });

  const reveal = (path: string) => run(async () => {
    const res = await post<{ path: string; value: string | null }>(`${api}/reveal`, { path });
    setRevealed((r) => ({ ...r, [path]: res.value }));
  });

  const hide = (path: string) => {
    setRevealed((r) => { const out = { ...r }; delete out[path]; return out; });
    setDrafts((d) => { const out = { ...d }; delete out[path]; return out; });
  };

  // The tick shows at once; it goes back if the server refuses.
  const tick = () => {
    setTicking(true);
    void run(async () => take(await post<DocumentDetail>(`${api}/checked`, {}))).finally(() => setTicking(false));
  };
  const chooseForm = () => run(async () => {
    const next = await post<DocumentDetail>(`${api}/form-type`, { formType: formChoice });
    setFlagged(flaggedPaths(next));
    take(next);
  });
  const handOff = () => run(async () => setDone(await post<HandoffResult>(`${api}/handoff`, { route: "sheet" })));
  const newImage = () => {
    void fetch(api).then((r) => (r.ok ? r.json() : null)).then((d: DocumentDetail | null) => {
      if (d?.image) setDetail((old) => ({ ...old, image: d.image }));
    }).catch(() => undefined);
  };

  if (done) return <Done done={done} lang={lang} />;

  const errorLine = error ? <p className={s.error} role="alert">{c.errors[error] ?? c.errors.server_error}</p> : null;
  const flaggedSet = new Set(flagged);
  const firstList = fields.filter((f) => flaggedSet.has(f.path));
  const restList = fields.filter((f) => !flaggedSet.has(f.path));
  const sections: { key: string; title: string; rows: FieldState[] }[] = [];
  for (const f of restList) {
    let sec = sections.find((x) => x.key === f.section);
    if (!sec) {
      const title = f.section === "form" ? c.formSection : f.section === "boxes" ? c.boxesSection : (spec?.groups.find((g) => g.key === f.section)?.label ?? f.section);
      sec = { key: f.section, title, rows: [] };
      sections.push(sec);
    }
    sec.rows.push(f);
  }
  // Groups with no rows yet still get a heading, so a row can be added.
  for (const g of spec?.groups ?? []) if (!sections.some((x) => x.key === g.key)) sections.push({ key: g.key, title: g.label, rows: [] });

  const row = (f: FieldState) => (
    <FieldRow key={f.path} f={f} lang={lang} busy={busy} draft={drafts[f.path]} revealed={revealed[f.path]} dirty={dirty(f)}
      onDraft={(v) => setDrafts((d) => ({ ...d, [f.path]: v }))}
      onUndo={() => setDrafts((d) => { const out = { ...d }; delete out[f.path]; return out; })}
      onSave={() => { const v = drafts[f.path] ?? null; save([{ path: f.path, value: typeof v === "string" && v.trim() === "" ? null : v }]); }}
      onConfirm={() => save([{ path: f.path, confirm: true }])}
      onShow={() => reveal(f.path)} onHide={() => hide(f.path)} />
  );

  return (
    <div className={s.split}>
      <div className={s.photoCol}>
        <div className={s.panel}>
          <h2>{c.photoH}</h2>
          {detail.image ? <PhotoViewer url={detail.image.url} mimeType={detail.image.mimeType} lang={lang} onExpired={newImage} /> : null}
        </div>
      </div>

      <div>
        <div className={s.panel} data-testid="check">
          <h2>{manual ? c.manualH : c.readH}</h2>
          <p className={s.sub}>{detail.client.label} · {formType ?? c.unknownForm}{detail.view.issuer ? ` · ${detail.view.issuer}` : ""}</p>
          <p className={s.summary}>
            <StatusTag status={detail.view.status} lang={lang} />
            {detail.fields && <span data-testid="open-count" data-open={detail.openCount}>{c.openLeft(detail.openCount)}</span>}
          </p>
          <p className={s.note}>{manual ? c.manualSub : c.readSub}</p>

          {!detail.fields ? (
            <div className={s.row} data-testid="pick-form">
              <label htmlFor="form-choice">{c.pickForm}</label>
              <select id="form-choice" className={s.select} value={formChoice} onChange={(e) => setFormChoice(e.target.value as FormKey)}>
                {FORM_KEYS.map((k) => <option key={k} value={k}>{k} · {FORM_SPECS[k].title}</option>)}
              </select>
              <button type="button" className={s.btn} onClick={chooseForm} disabled={busy}>{c.useForm}</button>
            </div>
          ) : (
            <>
              {firstList.length > 0 && (
                <section data-testid="flagged">
                  <h3>{c.flaggedH}</h3>
                  {firstList.map(row)}
                </section>
              )}
              <section data-testid="all-fields">
                <h3>{c.allH}</h3>
                {sections.map((sec) => {
                  const g = spec?.groups.find((x) => x.key === sec.key);
                  const rowsHere = new Set(fields.filter((f) => f.section === sec.key && f.row !== undefined).map((f) => f.row as number));
                  const canAdd = g && rowsHere.size < g.max && pendingRow[g.key] === undefined;
                  let lastRow: number | undefined;
                  return (
                    <div key={sec.key} data-section={sec.key}>
                      <h4 className={s.secTitle}>{sec.title}</h4>
                      {sec.rows.map((f) => {
                        const head = f.row !== undefined && f.row !== lastRow ? <p className={s.muted} key={`${f.path}-h`}>{c.rowN(f.row + 1)}</p> : null;
                        lastRow = f.row;
                        return [head, row(f)];
                      })}
                      {canAdd && <button type="button" className={`${s.btn} ${s.quiet} ${s.small}`} onClick={() => setPendingRow((p) => ({ ...p, [g.key]: rowsHere.size }))}>{c.addRow}</button>}
                    </div>
                  );
                })}
              </section>
            </>
          )}

          {detail.fields && (
            <label className={s.check}>
              <input type="checkbox" data-testid="checked-tick" checked={checked || ticking} disabled={busy || checked || detail.openCount > 0 || anyDirty} onChange={tick} />
              <span>
                {c.checkedTick}
                {!checked && detail.openCount > 0 && <span className={s.note} style={{ display: "block" }}>{c.tickNeedsFlags}</span>}
                {!checked && detail.openCount === 0 && anyDirty && <span className={s.note} style={{ display: "block" }}>{c.tickNeedsSave}</span>}
                {checked && detail.checkedByName && detail.view.checkedAt && <span className={s.note} style={{ display: "block" }}>{c.checkedBy(detail.checkedByName, shortDate(lang, detail.view.checkedAt))}</span>}
              </span>
            </label>
          )}
          {errorLine}
        </div>

        {checked && (
          <div className={`${s.panel} ${s.handoff}`} data-testid="handoff">
            <h2>{c.handoffH}</h2>
            <p className={s.sub}>{c.handoffSub}</p>
            <div className={s.row}>
              <a className={s.btn} href={`${api}/sheet?format=pdf`} download data-testid="sheet-pdf">{c.sheetPdf}</a>
              <a className={`${s.btn} ${s.quiet}`} href={`${api}/sheet?format=csv`} download data-testid="sheet-csv">{c.sheetCsv}</a>
            </div>
            <p className={s.note}>{c.sheetNote}</p>
            {detail.archiveName && (
              <>
                <h3>{c.archiveName}</h3>
                <div className={s.row}>
                  <span className={s.code} data-testid="archive-name">{detail.archiveName}</span>
                  <button type="button" className={`${s.btn} ${s.quiet} ${s.small}`} onClick={() => {
                    void navigator.clipboard?.writeText(detail.archiveName ?? "").then(() => setCopied(true), () => undefined);
                  }}>{copied ? c.copied : c.copy}</button>
                </div>
              </>
            )}
            <p className={s.note}>{c.deleteNote}</p>
            <div className={s.row}>
              <button type="button" className={s.btn} onClick={handOff} disabled={busy} data-testid="mark-entered">{c.markEntered}</button>
            </div>
            {errorLine}
          </div>
        )}

        <div className={`${s.panel} ${s.section}`}>
          <h2>{c.checklistH}</h2>
          <Checklist items={detail.checklist} lang={lang} />
        </div>
      </div>
    </div>
  );
}

function FieldRow(props: {
  f: FieldState; lang: Language; busy: boolean; draft: Value | undefined; revealed: string | null | undefined; dirty: boolean;
  onDraft: (v: Value) => void; onUndo: () => void; onSave: () => void; onConfirm: () => void; onShow: () => void; onHide: () => void;
}) {
  const { f, lang, busy, draft, revealed, dirty } = props;
  const c = COPY[lang];
  const label = `${f.label}${f.box ? ` (box ${f.box})` : ""}${f.row !== undefined ? `, ${c.rowN(f.row + 1).toLowerCase()}` : ""}`;
  const isOpen = f.open.length > 0;
  const hidden = f.masked && revealed === undefined;
  const text = typeof draft === "string" ? draft : f.masked ? (revealed ?? "") : typeof f.value === "string" ? f.value : "";
  let input: React.ReactNode = null;
  if (f.kind === "group") input = null;
  else if (takesBoolean(f.kind)) {
    const on = typeof draft === "boolean" ? draft : f.value === true;
    input = (
      <label className={s.inline}>
        <input type="checkbox" checked={on} aria-label={label} disabled={busy} onChange={(e) => props.onDraft(e.target.checked)} />
        <span>{c.checkboxOn}</span>
      </label>
    );
  } else if (hidden) {
    input = <span className={s.masked} data-testid="masked">{typeof f.value === "string" ? f.value : c.blank}</span>;
  } else if (f.kind === "text" && (/address/i.test(f.label) || text.includes("\n"))) {
    input = <textarea className={s.input} aria-label={label} value={text} rows={Math.min(4, Math.max(1, text.split("\n").length))} disabled={busy} onChange={(e) => props.onDraft(e.target.value)} />;
  } else {
    input = <input className={s.input} aria-label={label} value={text} placeholder={c.blank} disabled={busy} inputMode={f.kind === "money" || f.kind === "count" ? "decimal" : undefined} onChange={(e) => props.onDraft(e.target.value)} />;
  }

  return (
    <div className={`${s.field} ${isOpen ? s.fieldOpen : ""}`} data-testid="field" data-path={f.path} data-open={isOpen ? "true" : "false"}>
      <div className={s.fieldHead}>
        <span className={s.fieldLabel}>{f.label}</span>
        {f.box && <span className={s.box}>Box {f.box}</span>}
      </div>
      <div className={s.fieldValue}>
        {input}
        {f.masked && (hidden
          ? <button type="button" className={`${s.btn} ${s.quiet} ${s.small}`} onClick={props.onShow} disabled={busy} data-testid="show">{c.show}</button>
          : <button type="button" className={`${s.btn} ${s.quiet} ${s.small}`} onClick={props.onHide} data-testid="hide">{c.hide}</button>)}
      </div>
      {(f.open.length > 0 || f.resolved.length > 0) && (
        <ul className={s.reasons}>
          {f.open.map((r, i) => <li key={`o${i}`} className={s.reasonOpen} data-testid="reason">{reasonText(lang, r, f.kind)}</li>)}
          {f.resolved.map((r, i) => <li key={`r${i}`} className={s.reasonDone}>{reasonText(lang, r, f.kind)}: {f.resolution === "corrected" ? c.corrected : c.confirmed}</li>)}
        </ul>
      )}
      {f.masked && !hidden && <p className={s.note}>{c.revealNote}</p>}
      {(dirty || isOpen) && (
        <div className={s.actions}>
          {dirty && <button type="button" className={`${s.btn} ${s.small}`} onClick={props.onSave} disabled={busy} data-testid="save">{c.save}</button>}
          {dirty && <button type="button" className={`${s.btn} ${s.quiet} ${s.small}`} onClick={props.onUndo} disabled={busy}>{c.undo}</button>}
          {isOpen && !dirty && <button type="button" className={`${s.btn} ${s.quiet} ${s.small}`} onClick={props.onConfirm} disabled={busy} data-testid="confirm">{c.confirm}</button>}
        </div>
      )}
    </div>
  );
}

function Done({ done, lang }: { done: HandoffResult; lang: Language }) {
  const c = COPY[lang];
  const items: ChecklistItem[] = done.checklist;
  return (
    <div className={`${s.panel} ${s.section}`} data-testid="done">
      <h2>{c.doneH}</h2>
      <p className={s.sub}>{done.client.label} · {c.doneSub}</p>
      <h3>{c.checklistH}</h3>
      <Checklist items={items} lang={lang} />
      <Link className={s.back} href="/desk/tax">{c.back}</Link>
    </div>
  );
}
