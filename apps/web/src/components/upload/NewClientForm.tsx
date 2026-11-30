"use client";
// A new client tells the office who they are, then sends documents through the link the server makes for them.
// Those files are held until the office confirms the client (lib/upload/store.ts, THE NEW-CLIENT RULE).
import type { Language } from "@agency/core/contracts";
import { useRef, useState } from "react";
import { HtmlLang } from "@/components/quote/HtmlLang";
import { TelText } from "@/components/quote/TelText";
import { officePhone as toPhone } from "@/lib/quote/copy";
import { COPY, toUploadError, type UploadError } from "@/lib/upload/copy";
import { SESSION_PATH } from "@/lib/upload/session";
import { LangToggle } from "./LangToggle";

type Field = "name" | "phone" | "email";

const phoneDigits = (s: string) => s.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

function problems(v: Record<Field, string>): Field[] {
  const out: Field[] = [];
  if (!v.name.trim() || v.name.trim().length > 120) out.push("name");
  if (!/^\d{10}$/.test(phoneDigits(v.phone))) out.push("phone");
  if (v.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) out.push("email");
  return out;
}

export function NewClientForm({ office, officeName, officePhone, initialLang, sample }: {
  office: string;
  officeName: string;
  officePhone: string | null;
  initialLang: Language;
  /** demo mode only: start filled in with the sample client, still editable */
  sample?: { name: string; phone: string };
}) {
  const [lang, setLang] = useState<Language>(initialLang);
  const [preferred, setPreferred] = useState<Language>(initialLang);
  const [values, setValues] = useState<Record<Field, string>>({ name: sample?.name ?? "", phone: sample?.phone ?? "", email: "" });
  const [bad, setBad] = useState<Field[]>([]);
  const [error, setError] = useState<UploadError | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const c = COPY[lang];
  /** as the page shows it, so the error's words and its tel: link match */
  const phone = toPhone(officePhone)?.display ?? null;
  const errFor: Record<Field, string> = { name: c.errName, phone: c.errPhone, email: c.errEmail };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const p = problems(values);
    setBad(p);
    if (p.length) return focusField(p[0]!);
    setSaving(true);
    try {
      const res = await fetch("/api/upload/new-client", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ office, name: values.name.trim(), phone: values.phone, email: values.email.trim(), language: preferred }),
      });
      const body = (await res.json().catch(() => null)) as { created?: boolean; error?: string; fields?: Field[] } | null;
      if (res.status === 201 && body?.created) {
        // The server set the upload cookie; the token never comes to this page.
        window.location.replace(`${SESSION_PATH}?lang=${lang}`);
        return;
      }
      if (body?.error === "invalid_fields" && body.fields?.length) {
        setBad(body.fields);
        focusField(body.fields[0]!);
      } else setError(toUploadError(body?.error));
    } catch {
      setError("network");
    }
    setSaving(false);
  }

  /** After a failed send: move to the first field to fix (its error is tied to it by aria-describedby). */
  function focusField(k: Field) {
    formRef.current?.querySelector<HTMLInputElement>(`#nc-${k}`)?.focus();
  }

  const input = "min-h-12 w-full rounded-xl border border-control bg-surface px-3 text-base text-text aria-[invalid=true]:border-block";
  const field = (k: Field, label: string, type: string, autoComplete: string) => (
    <div className="grid gap-1">
      <label htmlFor={`nc-${k}`} className="text-sm font-semibold text-text">{label}</label>
      <input
        id={`nc-${k}`} name={k} type={type} autoComplete={autoComplete} className={input} value={values[k]}
        aria-invalid={bad.includes(k)} aria-describedby={bad.includes(k) ? `nc-${k}-err` : undefined}
        aria-required={k === "email" ? undefined : true}
        inputMode={k === "phone" ? "tel" : undefined}
        onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))}
      />
      {bad.includes(k) && <p id={`nc-${k}-err`} className="m-0 text-sm font-semibold text-block"><span className="sr-only">{c.errorPrefix} </span>{errFor[k]}</p>}
    </div>
  );

  return (
    <main lang={lang} className="mx-auto min-h-dvh max-w-md bg-surface sm:my-6 sm:min-h-0 sm:overflow-hidden sm:rounded-3xl sm:border sm:border-rule sm:shadow-lg">
      <HtmlLang lang={lang} />
      <header className="flex items-start justify-between gap-3 bg-ink px-4 py-4 text-white">
        <div className="min-w-0">
          <p className="truncate text-lg font-bold">{officeName}</p>
          <h1 className="text-base font-normal">{c.newH}</h1>
        </div>
        <LangToggle lang={lang} label={c.langGroup} onChange={setLang} />
      </header>
      <form ref={formRef} className="grid gap-4 px-4 py-5" onSubmit={submit} noValidate>
        <p className="m-0 text-text">{c.newP(officeName)}</p>
        <p className="m-0 text-sm text-muted" data-testid="required-note">{c.required}</p>
        {field("name", c.name, "text", "name")}
        {field("phone", c.phone, "tel", "tel")}
        {field("email", c.email, "email", "email")}
        <div className="grid gap-1">
          <label htmlFor="nc-language" className="text-sm font-semibold text-text">{c.language}</label>
          <select id="nc-language" name="language" className={input} value={preferred} onChange={(e) => setPreferred(e.target.value === "es" ? "es" : "en")}>
            <option value="en" lang="en">{c.english}</option>
            <option value="es" lang="es">{c.spanish}</option>
          </select>
        </div>
        {error && <p role="alert" data-testid="new-client-error" className="m-0 rounded-xl border border-block px-3 py-2 text-sm font-semibold text-block"><TelText text={c.errors[error](officeName, phone)} phone={phone} /></p>}
        <button type="submit" disabled={saving} className="min-h-12 rounded-xl bg-ink px-4 text-base font-semibold text-white disabled:opacity-60">
          {saving ? c.saving : c.continue}
        </button>
      </form>
    </main>
  );
}
