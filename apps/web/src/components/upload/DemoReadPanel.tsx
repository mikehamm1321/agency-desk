"use client";
// Demo mode only: "What the tax office sees" after a sample document is received. While the reader runs, its steps;
// then the photo beside what it found, box by box, whether the two independent reads agree, the code checks, and a
// way into the tax desk. Says plainly whether Claude read it live or this is the recorded read.
import type { Language } from "@agency/core/contracts";
import { useEffect, useState } from "react";
import { DEMO_COPY, type DemoCopy } from "@/lib/upload/demo-copy";
import { docView, type DemoReply, type DocView, type FieldView } from "@/lib/upload/demo-view";
import type { SampleDoc } from "@/lib/upload/samples";

export type DemoReadState =
  | { status: "reading"; doc: SampleDoc }
  | { status: "done"; doc: SampleDoc; reply: DemoReply }
  | { status: "error"; doc: SampleDoc };

const STEP_MS = 700;

export function DemoReadPanel(props: { lang: Language; state: DemoReadState; onRetry: () => void }) {
  const d = DEMO_COPY[props.lang];
  const { state } = props;
  const view = state.status === "done" ? state.reply.documents.map(docView).find((v): v is DocView => v !== null) ?? null : null;
  return (
    <section
      id="office-view"
      aria-labelledby="office-h"
      data-testid="read-panel"
      data-status={state.status}
      data-live={state.status === "done" ? String(state.reply.live) : undefined}
      className="@container grid scroll-mt-4 gap-4 border-t border-rule bg-surface px-4 py-5 sm:rounded-3xl sm:border sm:shadow-lg sm:px-6"
    >
      <header className="grid gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="office-h" className="m-0 text-lg font-bold text-text">{d.panelH}</h2>
          {state.status === "done" && <SourceBadge d={d} live={state.reply.live} />}
        </div>
        <p className="m-0 text-sm text-muted">{d.panelIntro}</p>
      </header>

      {state.status === "reading" && <Reading d={d} />}
      {state.status === "error" && (
        <div role="alert" className="grid gap-2 rounded-xl border border-block px-3 py-3 text-sm text-block" data-testid="read-error">
          <p className="m-0 font-semibold">{d.error}</p>
          <button type="button" onClick={props.onRetry} className="min-h-11 justify-self-start rounded-lg border border-control bg-surface px-3 font-semibold text-text">{d.retry}</button>
        </div>
      )}
      {state.status === "done" && (
        <>
          <p className="m-0 text-sm text-muted" data-testid="read-source">{state.reply.live ? d.liveNote : d.recordedNote[state.reply.why ?? "no_key"]}</p>
          {view ? <Result d={d} doc={state.doc} view={view} /> : <p className="m-0 rounded-xl border border-rule px-3 py-2 text-sm text-warn" data-testid="read-manual">{d.manual}</p>}
          <div className="grid gap-2 border-t border-rule pt-4 @2xl:flex @2xl:items-center @2xl:justify-between">
            <p className="m-0 text-sm text-muted">{d.deskNote}</p>
            <a href="/desk/tax" className="flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-ink px-4 text-sm font-semibold text-white" data-testid="open-desk">
              {d.openDesk}
            </a>
          </div>
        </>
      )}
    </section>
  );
}

function SourceBadge({ d, live }: { d: DemoCopy; live: boolean }) {
  return (
    <span
      data-testid="read-badge"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${live ? "border-ok text-ok" : "border-control text-muted"}`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${live ? "bg-ok" : "bg-control"}`} />
      {live ? d.liveBadge : d.recordedBadge}
    </span>
  );
}

function Reading({ d }: { d: DemoCopy }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStep((s) => Math.min(s + 1, d.steps.length - 1)), STEP_MS);
    return () => clearInterval(t);
  }, [d.steps.length]);
  return (
    <div className="grid gap-3" data-testid="read-progress">
      <p className="m-0 text-sm font-semibold text-text" role="status">{d.readingLabel}…</p>
      <div className="h-1.5 overflow-hidden rounded-full bg-bg" aria-hidden="true">
        <div className="h-full rounded-full bg-info transition-[width] duration-700 ease-out" style={{ width: `${((step + 1) / (d.steps.length + 1)) * 100}%` }} />
      </div>
      <ol className="m-0 grid list-none gap-1.5 p-0 text-sm">
        {d.steps.map((s, i) => (
          <li key={s} className={`flex items-center gap-2 ${i <= step ? "text-text" : "text-muted"}`}>
            <span aria-hidden="true" className={`grid h-4 w-4 place-items-center rounded-full border ${i < step ? "border-ok bg-ok text-white" : i === step ? "border-info" : "border-rule"}`}>
              {i < step ? <Tick size={10} /> : i === step ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-info" /> : null}
            </span>
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Result({ d, doc, view }: { d: DemoCopy; doc: SampleDoc; view: DocView }) {
  return (
    <div className="grid gap-4 @2xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] @2xl:items-start">
      <figure className="m-0 grid gap-2 @2xl:sticky @2xl:top-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={doc.src} alt={d.photoAlt(doc.form)} width={1400} height={1040} className="h-auto w-full rounded-xl border border-rule" data-testid="read-photo" />
        <figcaption className="text-sm font-semibold text-text" data-testid="read-found">{d.found(view.formType, view.title, view.taxYear)}</figcaption>
      </figure>

      <div className="grid gap-4">
        <Agreement d={d} differ={view.differ} />
        <section aria-labelledby="fields-h" className="grid gap-2">
          <h3 id="fields-h" className="m-0 text-base font-semibold text-text">{d.fieldsH}</h3>
          <dl className="m-0 grid divide-y divide-rule rounded-xl border border-rule" data-testid="read-fields">
            {view.fields.map((f) => <FieldRow key={f.path} d={d} f={f} />)}
            {view.groups.map((g) => g.rows.map((row, i) => (
              <div key={`${g.key}.${i}`} className="grid gap-1 px-3 py-2" data-testid="read-group" data-group={g.key}>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{g.label}</dt>
                <dd className="m-0 grid gap-1">
                  {row.map((f) => (
                    <div key={f.path} data-testid="read-field" data-path={f.path} className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-muted">{f.label}</span>
                      <span className="text-right font-semibold tabular-nums text-text" data-testid="read-value">{f.value}</span>
                    </div>
                  ))}
                  <Flags d={d} flags={row.flatMap((f) => f.flags)} />
                </dd>
              </div>
            )))}
          </dl>
          <p className="m-0 text-xs text-muted">{d.blanks(view.blanks)} {d.tinNote}</p>
        </section>
        <section aria-labelledby="checks-h" className="grid gap-2">
          <h3 id="checks-h" className="m-0 text-base font-semibold text-text">{d.checksH}</h3>
          <ul className="m-0 grid list-none gap-1.5 p-0" data-testid="read-checks">
            {view.checks.map((c) => (
              <li key={c.check} data-testid="read-check" data-passed={c.passed} className="flex items-start gap-2 text-sm text-text">
                <span aria-hidden="true" className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full ${c.passed ? "bg-ok text-white" : "bg-warn text-white"}`}>
                  {c.passed ? <Tick size={10} /> : "!"}
                </span>
                <span>{d.checks[c.check]}<span className="sr-only">: {c.passed ? d.passed : d.failedCheck}</span></span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Agreement({ d, differ }: { d: DemoCopy; differ: string[] }) {
  const agree = differ.length === 0;
  return (
    <p data-testid="read-agree" data-agree={agree} className={`m-0 flex items-start gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${agree ? "border-ok text-ok" : "border-warn text-warn"}`}>
      <span aria-hidden="true" className="mt-0.5">{agree ? <Tick size={16} /> : "!"}</span>
      {agree ? d.agree : d.differ(differ.join(", "))}
    </p>
  );
}

function FieldRow({ d, f }: { d: DemoCopy; f: FieldView }) {
  return (
    <div className="grid gap-0.5 px-3 py-2" data-testid="read-field" data-path={f.path}>
      <dt className="text-xs text-muted">{f.box ? <b className="font-semibold text-text">{f.box} </b> : null}{f.label}</dt>
      <dd className="m-0 whitespace-pre-line text-sm font-semibold tabular-nums text-text" data-testid="read-value">
        {f.checkbox ? (f.value === "true" ? d.checked : "") : f.value}
      </dd>
      <Flags d={d} flags={f.flags} />
    </div>
  );
}

function Flags({ d, flags }: { d: DemoCopy; flags: FieldView["flags"] }) {
  const unique = [...new Set(flags)];
  if (!unique.length) return null;
  return <p className="m-0 text-xs font-semibold text-warn" data-testid="read-flag">{unique.map((f) => d.flag[f]).join(". ")}</p>;
}

function Tick({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}
