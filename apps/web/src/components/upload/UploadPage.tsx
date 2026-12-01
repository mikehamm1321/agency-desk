"use client";
// The client's phone page for a personal upload link (/u/s). The page never has the token: it is in an httpOnly
// cookie that only the server reads. The page never shows a file name or anything read from a file, except in demo
// mode for the demo's own sample documents: after one is received, the "What the tax office sees" panel shows what
// the reader found on it (/api/demo-read). A visitor's own file is never read in the demo.
import type { Language } from "@agency/core/contracts";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { HtmlLang } from "@/components/quote/HtmlLang";
import { TelText } from "@/components/quote/TelText";
import { officePhone } from "@/lib/quote/copy";
import { COPY, formLabel, toUploadError, type UploadError } from "@/lib/upload/copy";
import { DEMO_COPY } from "@/lib/upload/demo-copy";
import type { DemoReply } from "@/lib/upload/demo-view";
import { ACCEPT_ATTR, MAX_UPLOAD_BYTES, SNIFF_BYTES, sniffType, type AcceptedType } from "@/lib/upload/filetype";
import type { SampleDoc } from "@/lib/upload/samples";
import { UPLOAD_PATH } from "@/lib/upload/session";
import { DemoReadPanel, type DemoReadState } from "./DemoReadPanel";
import { LangToggle } from "./LangToggle";
import { LinkGone } from "./LinkGone";
import { SampleDocs } from "./SampleDocs";

/** The demo's reader (lib/upload/demo-read.ts). */
const DEMO_READ_PATH = "/api/demo-read";
/** The reading steps stay on screen at least this long, so a recorded read is seen to happen. */
const MIN_READING_MS = 2400;

async function demoRead(doc: SampleDoc, blob: Blob): Promise<DemoReply | null> {
  const form = new FormData();
  form.append("sample", doc.id);
  form.append("file", blob, doc.fileName);
  try {
    const res = await fetch(DEMO_READ_PATH, { method: "POST", body: form });
    if (!res.ok) return null;
    const body = (await res.json()) as DemoReply;
    return body && Array.isArray(body.documents) ? body : null;
  } catch {
    return null;
  }
}

export interface ClientChecklistItem {
  id: string;
  expected: string;
  from: string | null;
  received: boolean;
}

interface Sent {
  n: number;
  pdf: boolean;
  state: "sending" | "received";
  progress: number;
}

function sendFile(file: File, mimeType: AcceptedType, language: Language, onProgress: (p: number) => void): Promise<UploadError | null> {
  return new Promise((resolve) => {
    const name = (file.name || "upload").slice(-200);
    const form = new FormData();
    form.append("meta", JSON.stringify({ fileName: name, mimeType, bytes: file.size, language }));
    form.append("file", file, "upload");
    const xhr = new XMLHttpRequest();
    xhr.open("POST", UPLOAD_PATH);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => {
      const body = xhr.response as { received?: boolean; error?: string } | null;
      resolve(xhr.status === 200 && body?.received === true ? null : body?.error === "not_configured" ? "link_gone" : toUploadError(body?.error));
    };
    xhr.onerror = () => resolve("network");
    xhr.send(form);
  });
}

export function UploadPage(props: {
  officeName: string;
  officePhone: string | null;
  items: ClientChecklistItem[];
  initialLang: Language;
  awaitingConfirmation: boolean;
  /** demo mode only: offer the sample documents (lib/upload/samples.ts) */
  samples?: boolean;
}) {
  const [lang, setLang] = useState<Language>(props.initialLang);
  const [sent, setSent] = useState<Sent[]>([]);
  /** the last error, and which file it was about when one had started sending */
  const [error, setErrorState] = useState<{ code: UploadError; file?: { n: number; pdf: boolean }; seq: number } | null>(null);
  const errSeq = useRef(0);
  // A new key per error, so the same message twice in a row is announced again.
  const setError = (e: { code: UploadError; file?: { n: number; pdf: boolean } } | null) => setErrorState(e && { ...e, seq: ++errSeq.current });
  const [gone, setGone] = useState(false);
  /** demo mode: the sample being sent, the office's view of the last sample, and whether an own file was received */
  const [busy, setBusy] = useState<string | null>(null);
  const [read, setRead] = useState<DemoReadState | null>(null);
  const [ownFile, setOwnFile] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const count = useRef(0);
  const photoInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const c = COPY[lang];
  /** as the page shows it, so the error's words and its tel: link match */
  const phone = officePhone(props.officePhone)?.display ?? null;

  if (gone) return <LinkGone />;

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    // In the demo a visitor's own file is checked and received like any other, and never read.
    if (file && (await send(file)) && props.samples) setOwnFile(true);
  }

  /** Demo mode: fetch a committed sample photo, send it exactly like a file the visitor picked, then read it. */
  async function onSample(doc: SampleDoc) {
    setError(null);
    setBusy(doc.id);
    try {
      let file: File;
      try {
        const res = await fetch(doc.src);
        if (!res.ok) throw new Error("sample");
        file = new File([await res.blob()], doc.fileName, { type: "image/jpeg" });
      } catch {
        return setError({ code: "network" });
      }
      if (await send(file)) await readSample(doc, file);
    } finally {
      setBusy(null);
    }
  }

  async function readSample(doc: SampleDoc, file: Blob) {
    setRead({ status: "reading", doc });
    requestAnimationFrame(() => {
      const el = panel.current;
      if (el && el.getBoundingClientRect().top > window.innerHeight * 0.6) el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    const started = Date.now();
    const reply = await demoRead(doc, file);
    const wait = MIN_READING_MS - (Date.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    setRead(reply ? { status: "done", doc, reply } : { status: "error", doc });
  }

  async function retryRead(doc: SampleDoc) {
    try {
      const res = await fetch(doc.src);
      if (!res.ok) throw new Error("sample");
      await readSample(doc, await res.blob());
    } catch {
      setRead({ status: "error", doc });
    }
  }

  /** True when the file was received. */
  async function send(file: File): Promise<boolean> {
    setError(null);
    if (file.size > MAX_UPLOAD_BYTES) { setError({ code: "too_large" }); return false; }
    const type = sniffType(new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer()));
    if (!type || file.size === 0) { setError({ code: "wrong_type" }); return false; }
    const n = ++count.current;
    const pdf = type === "application/pdf";
    setSent((s) => [...s, { n, pdf, state: "sending", progress: 0 }]);
    const update = (patch: Partial<Sent>) => setSent((s) => s.map((x) => (x.n === n ? { ...x, ...patch } : x)));
    const result = await sendFile(file, type, lang, (progress) => update({ progress }));
    if (result === null) {
      update({ state: "received", progress: 100 });
      // Demo mode: the server ticked the matching checklist line (in a signed cookie); re-render the list from it.
      // Client state (what was sent, the read panel, the language) is kept by a refresh.
      if (props.samples) router.refresh();
      return true;
    }
    setSent((s) => s.filter((x) => x.n !== n));
    if (result === "link_gone") { setGone(true); return false; }
    setError({ code: result, file: { n, pdf } });
    return false;
  }

  const anyReceived = sent.some((s) => s.state === "received");
  const btn = "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold";
  const errorText = !error ? "" : `${error.file ? `${c.fileLabel(error.file.n, error.file.pdf)}: ` : ""}${c.errors[error.code](props.officeName, phone)}`;

  return (
    <div lang={lang} className={read ? "lg:flex lg:items-start lg:justify-center lg:gap-6 lg:px-6" : undefined}>
    <main lang={lang} className={`mx-auto min-h-dvh max-w-md bg-surface sm:my-6 sm:min-h-0 sm:overflow-hidden sm:rounded-3xl sm:border sm:border-rule sm:shadow-lg ${read ? "lg:mx-0 lg:w-[28rem] lg:shrink-0" : ""}`}>
      <HtmlLang lang={lang} />
      <header className="flex items-start justify-between gap-3 bg-ink px-4 py-4 text-white">
        <div className="min-w-0">
          <p className="truncate text-lg font-bold" data-testid="office-name">{props.officeName}</p>
          <h1 className="text-base font-normal">{c.hello}</h1>
        </div>
        <LangToggle lang={lang} label={c.langGroup} onChange={setLang} />
      </header>

      <div className="grid gap-4 px-4 py-5">
        <p className="m-0 text-text">{c.intro}</p>
        {props.awaitingConfirmation && (
          <p className="m-0 rounded-xl border border-rule px-3 py-2 text-sm text-warn" data-testid="pending-note">{c.pending(props.officeName)}</p>
        )}

        <p className="m-0 text-sm text-text" data-testid="privacy-note">{c.privacy(props.officeName)}</p>

        <div className="grid gap-3">
          <button type="button" className={`${btn} bg-ink text-white`} aria-describedby="upload-hint" onClick={() => photoInput.current?.click()}>
            <CameraIcon /> {c.takePhoto}
          </button>
          <button type="button" className={`${btn} border border-control bg-surface text-text`} aria-describedby="upload-hint" onClick={() => fileInput.current?.click()}>
            <FileIcon /> {c.chooseFile}
          </button>
          <input ref={photoInput} data-testid="photo-input" type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} />
          <input ref={fileInput} data-testid="file-input" type="file" accept={ACCEPT_ATTR} className="hidden" onChange={onPick} />
          <p id="upload-hint" className="m-0 text-sm text-muted">{c.hint}</p>
        </div>

        {props.samples && <SampleDocs lang={lang} busy={busy} onSend={onSample} />}

        {/* role="alert" announces it once; no aria-live wrapper as well, or it is read twice. */}
        {error && (
          <p key={error.seq} role="alert" data-testid="upload-error" className="m-0 rounded-xl border border-block px-3 py-2 text-sm font-semibold text-block" data-error={error.code}>
            <TelText text={errorText} phone={phone} />
          </p>
        )}

        {sent.length > 0 && (
          <section aria-labelledby="sent-h" className="grid gap-2">
            <h2 id="sent-h" className="m-0 text-base font-semibold text-text">{c.sentH}</h2>
            <ul className="m-0 grid list-none gap-2 p-0" aria-live="polite">
              {sent.map((s) => (
                <li key={s.n} data-testid="sent-item" data-state={s.state} className="rounded-xl border border-rule px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-text">{c.fileLabel(s.n, s.pdf)}</span>
                    {s.state === "received"
                      ? <span className="flex items-center gap-1 font-semibold text-ok"><TickIcon /> {c.received}</span>
                      : <span className="text-sm text-muted">{c.sending} <span className="tabular-nums" aria-hidden="true" data-testid="sent-percent">{s.progress}%</span></span>}
                  </div>
                  {s.state === "sending" && (
                    <progress className="mt-2 h-2 w-full" max={100} value={s.progress} aria-label={c.fileLabel(s.n, s.pdf)} aria-valuetext={`${s.progress}%`} />
                  )}
                </li>
              ))}
            </ul>
            {anyReceived && <p className="m-0 text-sm text-muted" data-testid="done-note">{c.doneNote}</p>}
            {ownFile && <p className="m-0 text-sm text-muted" data-testid="own-file-note">{DEMO_COPY[lang].ownFile}</p>}
          </section>
        )}

        <section aria-labelledby="list-h" className="grid gap-2">
          <h2 id="list-h" className="m-0 text-base font-semibold text-text">{c.checklistH}</h2>
          {props.items.length === 0 ? (
            <p className="m-0 text-sm text-muted">{c.checklistEmpty}</p>
          ) : (
            <ul className="m-0 grid list-none gap-2 p-0">
              {props.items.map((i) => (
                <li key={i.id} data-testid="checklist-item" data-received={i.received} className="flex items-center justify-between gap-3 rounded-xl border border-rule bg-bg px-3 py-2">
                  <div className="min-w-0">
                    <b className="block text-text">
                      {i.expected}
                      {formLabel(i.expected, lang) && <span className="font-normal text-muted" data-testid="form-label"> ({formLabel(i.expected, lang)})</span>}
                    </b>
                    {i.from && <span className="block truncate text-sm text-muted">{i.from}</span>}
                  </div>
                  {i.received
                    ? <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-ok"><TickIcon /> {c.received}</span>
                    : <span className="shrink-0 text-sm text-muted">{c.needed}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
    {read && (
      <div ref={panel} className="sm:mx-auto sm:mb-6 sm:max-w-3xl lg:mx-0 lg:my-6 lg:min-w-0 lg:max-w-4xl lg:flex-1">
        <DemoReadPanel lang={lang} state={read} onRetry={() => retryRead(read.doc)} />
      </div>
    )}
    </div>
  );
}

const icon = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

function CameraIcon() {
  return <svg {...icon}><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>;
}
function FileIcon() {
  return <svg {...icon}><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4" /></svg>;
}
function TickIcon() {
  return <svg {...icon} width={18} height={18}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}
