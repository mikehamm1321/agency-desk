"use client";
// The public calculator: type, a few questions, the estimate, then the contact step and "sent".
// Every price on this page comes from POST /api/quote/estimate; the browser only shows it. "Sent" is shown only
// when the agency's server said it received the request.
import { useEffect, useRef, useState } from "react";
import type { Language, QuoteAnswers, QuoteLine } from "@agency/core/contracts";
import type { QuoteEstimate } from "@agency/core/quote";
import { answerProblems, answerSummary, defaultRaw, toAnswers, type FieldProblem, type RawAnswers } from "@/lib/quote/answers";
import { buildIntake, fetchEstimate, type BestTime } from "@/lib/quote/client";
import { COPY, dollars } from "@/lib/quote/copy";
import { EMBED_HEIGHT_MESSAGE, EMBED_TOP_MESSAGE, postToParent } from "@/lib/quote/embed";
import type { PublicOffice } from "@/lib/quote/offices";
import { LINES, QUESTIONS, type Question } from "@/lib/quote/questions";
import { submitIntake } from "@/lib/quote/submit";
import { HtmlLang } from "./HtmlLang";
import { TelText } from "./TelText";
import { LineIcon, ShieldMark } from "./Icons";
import { Turnstile, type TurnstileHandle } from "./Turnstile";
import styles from "./quote.module.css";

type Screen = "type" | "info" | "estimate" | "contact" | "done";
const STEP_OF: Record<Screen, number> = { type: 1, info: 2, estimate: 3, contact: 3, done: 4 };

interface Result {
  answers: QuoteAnswers;
  estimate: QuoteEstimate;
  /** made once per estimate, so sending twice never makes two requests */
  requestId: string;
}

interface Sent {
  requestId: string;
  line: QuoteLine;
  answers: QuoteAnswers;
  carrier: string;
  cents: number;
  period: QuoteEstimate["period"];
  days: number | null;
  name: string;
  phone: string;
  best: BestTime;
}

const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-[18px] py-2.5 text-[15px] font-bold disabled:opacity-60";
const btnPrimary = `${btn} bg-[var(--qc-brand)] text-[var(--qc-on-brand)]`;
const btnGold = `${btn} bg-[var(--qc-gold-btn)] text-[var(--qc-on-gold)]`;
// Controls take the --control border (3:1 or more); --rule stays for panels and dividers.
const btnQuiet = `${btn} border border-control bg-surface text-text`;
const panel = "rounded-[14px] border border-rule bg-surface p-4 shadow-sm sm:p-[22px]";
const inputCls = "min-h-11 w-full rounded-[10px] border border-control bg-surface px-3 py-2.5 text-text aria-[invalid=true]:border-block";
const errCls = "text-[13px] font-semibold text-block";

const fieldId = (k: string) => `q-${k}`;

const fmtPhone = (digits: string) => (digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : digits);

export function QuoteCalculator(props: { office: PublicOffice; initialLang: Language; initialLine: QuoteLine | null; embed: boolean }) {
  const { office, embed } = props;
  const demo = office.demo;
  const [lang, setLang] = useState<Language>(props.initialLang);
  const [screen, setScreen] = useState<Screen>(props.initialLine ? "info" : "type");
  const [line, setLine] = useState<QuoteLine | null>(props.initialLine);
  const [raw, setRaw] = useState<RawAnswers>(() => (props.initialLine ? defaultRaw(props.initialLine) : {}));
  const [problems, setProblems] = useState<FieldProblem[]>([]);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [best, setBest] = useState<BestTime>("pm");
  const [contactErrors, setContactErrors] = useState<{ name?: boolean; phone?: boolean }>({});
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const turnstileRef = useRef<TurnstileHandle | null>(null);

  const t = COPY[lang];
  const pick = (w: readonly [string, string]) => w[lang === "es" ? 1 : 0];
  const rootRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const busy = useRef(false);

  // After a step change made by the visitor: focus the new heading and bring the top into view.
  useEffect(() => {
    if (!moved.current) return;
    const h = rootRef.current?.querySelector<HTMLElement>("[data-screen] h2");
    h?.focus({ preventScroll: true });
    if (embed) postToParent({ type: EMBED_TOP_MESSAGE });
    else window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [screen, embed]);

  /** After a failed check: move to the first field to fix (its error is tied to it by aria-describedby). */
  const focusFirst = (ids: string[]) => {
    requestAnimationFrame(() => {
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el) return el.focus();
      }
    });
  };

  // Embedded: tell the host page how tall the calculator is, whenever it changes.
  useEffect(() => {
    if (!embed || !rootRef.current) return;
    const el = rootRef.current;
    let last = 0;
    const send = () => {
      const height = Math.ceil(el.getBoundingClientRect().height);
      if (height !== last) {
        last = height;
        postToParent({ type: EMBED_HEIGHT_MESSAGE, height });
      }
    };
    const ro = new ResizeObserver(send);
    ro.observe(el);
    send();
    return () => ro.disconnect();
  }, [embed]);

  const go = (s: Screen) => {
    moved.current = true;
    setScreen(s);
  };

  const chooseLine = (l: QuoteLine) => {
    setLine(l);
    setRaw(defaultRaw(l));
    setProblems([]);
    setFailure(null);
    setResult(null);
    go("info");
  };

  const seeEstimate = async () => {
    if (!line || busy.current) return;
    const found = answerProblems(line, raw);
    setProblems(found);
    setFailure(null);
    // A chip group's first chip carries the question's id, so every kind of question can take the focus.
    if (found.length) return focusFirst(found.map((p) => fieldId(p.k)));
    busy.current = true;
    setLoading(true);
    const r = await fetchEstimate(office.slug, toAnswers(line, raw));
    busy.current = false;
    setLoading(false);
    if (!r.ok) {
      setFailure(r.error === "network" ? t.errors.network : t.errors.fix);
      return;
    }
    const lowest = r.estimate.carriers.find((c) => c.lowest) ?? r.estimate.carriers[0];
    setResult({ answers: r.answers, estimate: r.estimate, requestId: crypto.randomUUID() });
    setChosen(lowest?.carrier ?? null);
    go("estimate");
  };

  const send = async () => {
    if (!result || busy.current) return;
    const input = {
      requestId: result.requestId, office: office.slug, answers: result.answers, chosenCarrier: chosen,
      name, phone, best, language: lang,
    };
    // The contact details first: only their problems are shown here (the token comes after them).
    const check = buildIntake({ ...input, turnstileToken: "" });
    const paths = check.success ? [] : check.error.issues.map((i) => i.path.join("."));
    const errs = { name: paths.includes("contact.name"), phone: paths.includes("contact.phone") };
    setContactErrors(errs);
    if (errs.name || errs.phone) return focusFirst([...(errs.name ? ["c-name"] : []), ...(errs.phone ? ["c-phone"] : [])]);
    busy.current = true;
    setSending(true);
    setSendFailed(false);
    let ok = false;
    let data: ReturnType<typeof buildIntake> | null = null;
    try {
      const token = (await turnstileRef.current?.token()) ?? null;
      data = token ? buildIntake({ ...input, turnstileToken: token }) : null;
      if (data?.success) ok = (await submitIntake(data.data, { token: async () => token })).ok;
    } finally {
      // A token is good for one send; a retry needs a fresh one.
      turnstileRef.current?.reset();
      busy.current = false;
      setSending(false);
    }
    if (!ok || !data?.success) {
      setSendFailed(true);
      return;
    }
    const built = data;
    const c = result.estimate.carriers.find((x) => x.carrier === chosen) ?? result.estimate.carriers[0];
    setSent({
      requestId: result.requestId, line: result.answers.line, answers: result.answers, carrier: c?.carrier ?? "",
      cents: c?.cents ?? 0, period: result.estimate.period, days: result.estimate.days,
      name: built.data.contact.name, phone: built.data.contact.phone, best,
    });
    go("done");
  };

  const again = () => {
    setLine(null);
    setRaw({});
    setResult(null);
    setChosen(null);
    setName("");
    setPhone("");
    setSent(null);
    setSendFailed(false);
    go("type");
  };

  const unit = (period: QuoteEstimate["period"], days: number | null) => (period === "event" ? t.perEvent(days ?? 1) : t.perMonth);
  const step = STEP_OF[screen];

  return (
    <div ref={rootRef} lang={lang} className={`${styles.qc} ${embed ? styles.embed : ""} text-text`} data-embed={embed ? "1" : undefined}>
      <HtmlLang lang={lang} />
      {demo && <div className="bg-ink px-4 py-2 text-center text-[13px] text-white" data-testid="demo-banner">{t.demoBanner}</div>}
      <header className="border-b border-rule bg-surface">
        <div className="mx-auto flex max-w-[1080px] flex-wrap items-center gap-3.5 px-4 py-3">
          <div className="flex items-center gap-2.5 font-bold">
            <div className="grid h-9 w-9 place-items-center rounded-[10px] bg-[var(--qc-brand)] text-white"><ShieldMark /></div>
            <div>{office.name}<small className="block text-xs font-medium text-muted">{t.tagline}</small></div>
          </div>
          <div className="flex-1" />
          <div role="group" aria-label={t.languageLabel} className="inline-flex rounded-full border border-control bg-bg p-[3px]">
            {(["en", "es"] as const).map((l) => (
              <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)}
                className="min-h-11 min-w-11 rounded-full px-3.5 text-sm font-semibold text-muted aria-pressed:bg-surface aria-pressed:text-text aria-pressed:shadow-sm">
                {l === "en" ? "English" : "Español"}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className={`mx-auto max-w-[1080px] px-4 ${embed ? "pb-6 pt-5" : "pb-14 pt-6"}`}>
        <h1 className="mb-2 text-[clamp(25px,4.2vw,36px)] font-bold leading-[1.12] tracking-[-0.4px]">{t.h1}</h1>
        <p className="max-w-[64ch] text-muted">{t.lede(demo)}</p>

        <ol className="my-5 flex list-none flex-wrap gap-2 p-0" aria-label={t.stepsLabel}>
          {t.steps.map((label, i) => {
            const n = i + 1;
            const state = n === step ? "on" : n < step ? "done" : "todo";
            return (
              <li key={label} aria-current={state === "on" ? "step" : undefined}
                className={`flex items-center gap-2 rounded-full border bg-surface py-1.5 pl-1.5 pr-3 text-sm ${state === "on" ? "border-gold text-text" : "border-rule text-muted"}`}>
                <span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${state === "on" ? "bg-[var(--qc-brand)] text-white" : state === "done" ? "bg-[var(--qc-pick)] text-text" : "bg-bg"}`}>
                  {state === "done" ? <><span aria-hidden="true">✓</span><span className="sr-only">{t.stepDone} </span></> : n}
                </span>
                {label}
              </li>
            );
          })}
        </ol>

        {screen === "type" && (
          <section className={panel} data-screen="type">
            <h2 tabIndex={-1} className="mb-1 text-[21px] font-bold">{t.typeH}</h2>
            <p className="mb-4 text-[15px] text-muted">{t.typeSub}</p>
            {(["personal", "business"] as const).map((g) => (
              <div key={g}>
                <p className="mb-1.5 text-sm font-bold text-muted">{g === "personal" ? t.personal : t.business}</p>
                <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
                  {LINES.filter((l) => l.group === g).map((l) => (
                    <button key={l.id} type="button" data-line={l.id} onClick={() => chooseLine(l.id)}
                      className="grid gap-1.5 rounded-xl border-[1.5px] border-control bg-[var(--qc-soft)] p-3.5 text-left text-text hover:border-gold">
                      <span className="grid h-[38px] w-[38px] place-items-center rounded-[10px] bg-[var(--qc-pick)] text-text"><LineIcon line={l.id} /></span>
                      <b className="text-base">{t.lines[l.id][0]}</b>
                      <small className="text-[13px] leading-[1.35] text-muted">{t.lines[l.id][1]}</small>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </section>
        )}

        {screen === "info" && line && (
          <section className={panel} data-screen="info">
            <h2 tabIndex={-1} className="mb-1 text-[21px] font-bold">{t.lines[line][0]}</h2>
            <p className="mb-4 text-[15px] text-muted">{t.infoSub(demo)}</p>
            <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate onSubmit={(e) => { e.preventDefault(); void seeEstimate(); }}>
              {QUESTIONS[line].map((q) => (
                <QuestionField key={q.k} q={q} value={raw[q.k] ?? ""} lang={lang} demo={demo}
                  problem={problems.find((p) => p.k === q.k)} onChange={(v) => setRaw((r) => ({ ...r, [q.k]: v }))} />
              ))}
              <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
            </form>
            {(problems.length > 0 || failure) && (
              <p role="alert" data-testid="form-error" className="mt-4 text-sm font-semibold text-block">{failure ?? t.errors.fix}</p>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button type="button" className={btnPrimary} onClick={() => void seeEstimate()} disabled={loading} aria-busy={loading || undefined} data-action="see-estimate">
                {loading ? t.loading : t.seeEstimate}
              </button>
              <span role="status" className="sr-only">{loading ? t.loading : ""}</span>
              <button type="button" className={btnQuiet} onClick={() => go("type")}>{t.changeType}</button>
            </div>
          </section>
        )}

        {screen === "estimate" && result && (
          <section className={panel} data-screen="estimate">
            <div className="grid grid-cols-1 gap-[18px] lg:grid-cols-[1.25fr_1fr]">
              <div>
                <div className="rounded-[14px] border border-rule bg-[var(--qc-brand)] p-5 text-white" data-testid="range"
                  data-low-cents={result.estimate.range.lowCents} data-high-cents={result.estimate.range.highCents}>
                  <h2 tabIndex={-1} className="text-sm font-normal opacity-90">{t.estLabel(demo, t.lines[result.estimate.line][0])}</h2>
                  <div className="my-1 text-[clamp(30px,6vw,42px)] font-extrabold leading-[1.1] tracking-[-0.6px]">
                    <Range low={result.estimate.range.lowCents} high={result.estimate.range.highCents} to={t.to} />
                  </div>
                  <div className="text-[15px] opacity-90">
                    {unit(result.estimate.period, result.estimate.days)}
                    {result.estimate.yearRange && <>{" · "}<Range low={result.estimate.yearRange.lowCents} high={result.estimate.yearRange.highCents} to={t.to} /> {t.perYear}</>}
                  </div>
                  <div className="mt-2 text-sm font-semibold">{t.agentConfirms}</div>
                </div>
                <h3 id="carriers-h" className="mt-[18px] text-base font-bold">{t.compare(demo)}</h3>
                <p id="carriers-hint" className="mt-1 text-sm text-muted">{t.carrierHint}</p>
                {/* Native radios: one choice, read as "1 of 3", arrow keys move between them. */}
                <div className="mt-3.5 grid gap-2.5" role="radiogroup" aria-labelledby="carriers-h" aria-describedby="carriers-hint">
                  {result.estimate.carriers.map((c) => {
                    const note = office.carrierNotes[c.carrier];
                    return (
                      <label key={c.carrier} data-carrier={c.carrier} data-cents={c.cents}
                        className="relative grid min-h-11 cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-xl border-[1.5px] border-control bg-surface px-3.5 py-3 text-left text-text has-checked:border-gold has-checked:bg-[var(--qc-pick)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-gold">
                        <input type="radio" name="carrier" value={c.carrier} checked={chosen === c.carrier} onChange={() => setChosen(c.carrier)}
                          className="pointer-events-none absolute opacity-0" />
                        <b className="text-base">
                          {c.carrier}
                          {c.lowest && <span className="ml-1.5 inline-block rounded-full bg-[color-mix(in_srgb,var(--ok)_14%,transparent)] px-2 py-0.5 align-[2px] text-xs font-bold text-ok">{t.lowest}</span>}
                        </b>
                        <span className="text-right text-lg font-extrabold">
                          {dollars(c.cents)}
                          <small className="block text-right text-[13px] font-medium text-muted">{unit(c.period === "event" ? "event" : "month", result.estimate.days)}</small>
                        </span>
                        {note && <small className="col-span-2 text-[13px] text-muted">{pick(note)}</small>}
                      </label>
                    );
                  })}
                </div>
                <p className="mt-3.5 rounded-[10px] bg-[var(--qc-disc-bg)] px-3 py-2.5 text-[13px] text-warn" data-testid="disclaimer">{t.disclaimer(demo)}</p>
              </div>
              <div>
                <div className="rounded-xl border border-rule bg-[var(--qc-soft)] px-4 py-3.5">
                  <h3 className="mb-2 text-[15px] font-bold">{t.whyH}</h3>
                  <ul className="list-disc pl-[18px] text-sm text-muted">
                    {result.estimate.factors.map((f) => <li key={f} className="my-[3px]">{t.factors[f]}</li>)}
                  </ul>
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <button type="button" className={btnGold} onClick={() => go("contact")} data-action="request">{t.request}</button>
                  <button type="button" className={btnQuiet} onClick={() => go("info")}>{t.changeAnswers}</button>
                </div>
              </div>
            </div>
          </section>
        )}

        {screen === "contact" && result && (
          <section className={panel} data-screen="contact">
            <h2 tabIndex={-1} className="mb-1 text-[21px] font-bold">{t.contactH}</h2>
            <p className="mb-4 text-[15px] text-muted">{t.contactSub(demo)}</p>
            <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate onSubmit={(e) => { e.preventDefault(); void send(); }}>
              <div className="grid gap-1.5">
                <label htmlFor="c-name" className="text-[15px] font-semibold">{t.name}</label>
                <input id="c-name" name="name" type="text" autoComplete={demo ? "off" : "name"} placeholder={demo ? "Alex Sample" : undefined} maxLength={100}
                  className={inputCls} value={name} onChange={(e) => setName(e.target.value)} aria-required="true"
                  aria-invalid={contactErrors.name || undefined} aria-describedby={contactErrors.name ? "c-name-err" : undefined} />
                {contactErrors.name && <FieldError id="c-name-err" prefix={t.errorPrefix}>{t.errors.name}</FieldError>}
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="c-phone" className="text-[15px] font-semibold">{t.phone}</label>
                <input id="c-phone" name="phone" type="tel" inputMode="tel" autoComplete={demo ? "off" : "tel"} placeholder={demo ? "(555) 010-0100" : undefined} maxLength={32}
                  className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} aria-required="true"
                  aria-invalid={contactErrors.phone || undefined} aria-describedby={contactErrors.phone ? "c-phone-err" : undefined} />
                {contactErrors.phone && <FieldError id="c-phone-err" prefix={t.errorPrefix}>{t.errors.phone}</FieldError>}
              </div>
              <fieldset className="sm:col-span-2">
                <legend className="mb-1.5 text-[15px] font-semibold">{t.bestH}</legend>
                <div className="flex flex-wrap gap-2">
                  {(["am", "pm", "text"] as const).map((b) => (
                    <Chip key={b} name="best" value={b} checked={best === b} onChange={() => setBest(b)} label={t.best[b]} />
                  ))}
                </div>
              </fieldset>
              <Turnstile language={lang} handleRef={turnstileRef} />
              <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
            </form>
            {sendFailed && (
              <p role="alert" data-testid="send-error" className="mt-4 text-sm font-semibold text-block"><TelText text={t.errors.sendFailed(office.name, office.phone)} phone={office.phone} /></p>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button type="button" className={btnPrimary} onClick={() => void send()} disabled={sending} aria-busy={sending || undefined} data-action="send">
                {sending ? t.sending : sendFailed ? t.retry : t.send}
              </button>
              <button type="button" className={btnQuiet} onClick={() => go("estimate")}>{t.back}</button>
              <span role="status" className="sr-only">{sending ? t.sending : ""}</span>
            </div>
          </section>
        )}

        {screen === "done" && sent && (
          <section className={panel} data-screen="done" data-request-id={sent.requestId}>
            <div className="grid gap-3.5">
              <h2 tabIndex={-1} className="text-[21px] font-bold">{t.doneH(office.name)}</h2>
              <p>{t.doneP(demo)}</p>
              <div className="rounded-xl border border-dashed border-rule bg-[var(--qc-soft)] px-4 py-3.5 text-sm">
                <b>{t.ticketH}</b>
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1">
                  {([
                    [t.tk.type, t.lines[sent.line][0]],
                    [t.tk.est, `${dollars(sent.cents)} ${unit(sent.period, sent.days)}`],
                    [t.tk.carrier, sent.carrier],
                    [t.tk.name, sent.name],
                    [t.tk.phone, fmtPhone(sent.phone)],
                    [t.tk.best, t.best[sent.best]],
                    [t.tk.answers, answerSummary(sent.answers, lang)],
                  ] as const).map(([k, v]) => (
                    <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="m-0 font-semibold">{v}</dd></div>
                  ))}
                </dl>
              </div>
              {demo && <p>{t.deskP}</p>}
              <div className="mt-1 flex flex-wrap items-center gap-2.5">
                <button type="button" className={btnQuiet} onClick={again}>{t.again}</button>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className={`mx-auto max-w-[1080px] px-4 text-[13px] text-muted ${embed ? "pb-4" : "pb-10"}`}>
        <p>{t.footer(demo)}</p>
        {office.licenseLine && <p className="mt-1" data-testid="license-line">{office.licenseLine}</p>}
      </footer>
    </div>
  );
}

function Chip(props: { id?: string; name: string; value: string; checked: boolean; onChange: () => void; label: string }) {
  return (
    <label className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-[1.5px] border-control bg-surface px-3.5 py-2 text-sm font-semibold has-checked:border-gold has-checked:bg-[var(--qc-pick)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-gold">
      <input id={props.id} type="radio" className="pointer-events-none absolute opacity-0" name={props.name} value={props.value} checked={props.checked}
        onChange={props.onChange} />
      {props.label}
    </label>
  );
}

function QuestionField(props: { q: Question; value: string; lang: Language; demo: boolean; problem?: FieldProblem; onChange: (v: string) => void }) {
  const { q, value, lang, demo, problem, onChange } = props;
  const t = COPY[lang];
  const pick = (w: readonly [string, string]) => w[lang === "es" ? 1 : 0];
  const id = fieldId(q.k);
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  const invalid = problem ? true : undefined;
  /** the hint (when there is one) and the error (when there is one), so the hint is never lost */
  const describedBy = (hint: boolean) => [hint ? hintId : "", problem ? errId : ""].filter(Boolean).join(" ") || undefined;

  if (q.t === "zip") {
    return (
      <div className="grid content-start gap-1.5">
        <label htmlFor={id} className="text-[15px] font-semibold">{t.zip}</label>
        <input id={id} name="zip" type="text" inputMode="numeric" autoComplete={demo ? "off" : "postal-code"} maxLength={5} className={inputCls}
          value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} aria-describedby={describedBy(true)} />
        <span id={hintId} className="text-[13px] text-muted">{t.zipHint(demo)}</span>
        {problem && <FieldError id={errId} prefix={t.errorPrefix}>{t.errors.zip}</FieldError>}
      </div>
    );
  }
  if (q.t === "num") {
    return (
      <div className="grid content-start gap-1.5">
        <label htmlFor={id} className="text-[15px] font-semibold">{pick(q.label)}</label>
        <input id={id} name={q.k} type="number" inputMode="numeric" min={q.min} max={q.max} step={q.step ?? 1} className={inputCls}
          value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} aria-describedby={describedBy(!!q.hint)} />
        {q.hint && <span id={hintId} className="text-[13px] text-muted">{pick(q.hint)}</span>}
        {problem && <FieldError id={errId} prefix={t.errorPrefix}>{t.errors.range(q.min, q.max, q.step ?? 1)}</FieldError>}
      </div>
    );
  }
  if (q.t === "select") {
    return (
      <div className="grid content-start gap-1.5">
        <label htmlFor={id} className="text-[15px] font-semibold">{pick(q.label)}</label>
        <select id={id} name={q.k} className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} aria-describedby={describedBy(false)}>
          {Object.entries(q.o).map(([v, w]) => <option key={v} value={v}>{pick(w)}</option>)}
        </select>
        {problem && <FieldError id={errId} prefix={t.errorPrefix}>{t.errors.choice}</FieldError>}
      </div>
    );
  }
  return (
    <fieldset className={q.wide ? "sm:col-span-2" : undefined} aria-describedby={describedBy(false)}>
      <legend className="mb-1.5 text-[15px] font-semibold">{pick(q.label)}</legend>
      <div className="flex flex-wrap gap-2">
        {Object.entries(q.o).map(([v, w], i) => (
          <Chip key={v} id={i === 0 ? id : undefined} name={id} value={v} checked={value === v} onChange={() => onChange(v)} label={pick(w)} />
        ))}
      </div>
      {problem && <FieldError id={errId} prefix={t.errorPrefix} className="mt-1 block">{t.errors.choice}</FieldError>}
    </fieldset>
  );
}

/** A field's error: red, with a hidden "Error:" first so it is not told apart by colour only. */
function FieldError(props: { id: string; prefix: string; className?: string; children: React.ReactNode }) {
  return (
    <span id={props.id} className={`${errCls} ${props.className ?? ""}`}>
      <span className="sr-only">{props.prefix} </span>{props.children}
    </span>
  );
}

/** "$100 – $200", read aloud as "$100 to $200". */
function Range({ low, high, to }: { low: number; high: number; to: string }) {
  return <>{dollars(low)}<span aria-hidden="true"> – </span><span className="sr-only"> {to} </span>{dollars(high)}</>;
}
