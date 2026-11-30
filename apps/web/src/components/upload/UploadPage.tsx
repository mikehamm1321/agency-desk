"use client";
// The client's phone page for a personal upload link (/u/s). The page never has the token: it is in an httpOnly
// cookie that only the server reads. The page never shows a file name or anything read from a file.
import type { Language } from "@agency/core/contracts";
import { useRef, useState } from "react";
import { HtmlLang } from "@/components/quote/HtmlLang";
import { TelText } from "@/components/quote/TelText";
import { officePhone } from "@/lib/quote/copy";
import { COPY, formLabel, toUploadError, type UploadError } from "@/lib/upload/copy";
import { ACCEPT_ATTR, MAX_UPLOAD_BYTES, SNIFF_BYTES, sniffType, type AcceptedType } from "@/lib/upload/filetype";
import { SAMPLE_DOCS, type SampleDoc } from "@/lib/upload/samples";
import { UPLOAD_PATH } from "@/lib/upload/session";
import { LangToggle } from "./LangToggle";
import { LinkGone } from "./LinkGone";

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
    if (file) await send(file);
  }

  /** Demo mode: fetch a committed sample photo and send it exactly like a file the visitor picked. */
  async function onSample(doc: SampleDoc) {
    setError(null);
    let file: File;
    try {
      const res = await fetch(doc.src);
      if (!res.ok) throw new Error("sample");
      file = new File([await res.blob()], doc.fileName, { type: "image/jpeg" });
    } catch {
      return setError({ code: "network" });
    }
    await send(file);
  }

  async function send(file: File) {
    setError(null);
    if (file.size > MAX_UPLOAD_BYTES) return setError({ code: "too_large" });
    const type = sniffType(new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer()));
    if (!type || file.size === 0) return setError({ code: "wrong_type" });
    const n = ++count.current;
    const pdf = type === "application/pdf";
    setSent((s) => [...s, { n, pdf, state: "sending", progress: 0 }]);
    const update = (patch: Partial<Sent>) => setSent((s) => s.map((x) => (x.n === n ? { ...x, ...patch } : x)));
    const result = await sendFile(file, type, lang, (progress) => update({ progress }));
    if (result === null) return update({ state: "received", progress: 100 });
    setSent((s) => s.filter((x) => x.n !== n));
    if (result === "link_gone") return setGone(true);
    setError({ code: result, file: { n, pdf } });
  }

  const anyReceived = sent.some((s) => s.state === "received");
  const btn = "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold";
  const errorText = !error ? "" : `${error.file ? `${c.fileLabel(error.file.n, error.file.pdf)}: ` : ""}${c.errors[error.code](props.officeName, phone)}`;

  return (
    <main lang={lang} className="mx-auto min-h-dvh max-w-md bg-surface sm:my-6 sm:min-h-0 sm:overflow-hidden sm:rounded-3xl sm:border sm:border-rule sm:shadow-lg">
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

        {props.samples && (
          <section aria-labelledby="sample-h" className="grid gap-2 rounded-xl border border-dashed border-control px-3 py-3" data-testid="sample-docs">
            <h2 id="sample-h" className="m-0 text-base font-semibold text-text">{c.sampleH}</h2>
            <p className="m-0 text-sm text-muted">{c.sampleHint}</p>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_DOCS.map((d) => (
                <button key={d.form} type="button" className="min-h-11 rounded-xl border border-control bg-surface px-3 text-sm font-semibold text-text" onClick={() => onSample(d)}>
                  {c.sampleButton(d.form)}
                </button>
              ))}
            </div>
          </section>
        )}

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
