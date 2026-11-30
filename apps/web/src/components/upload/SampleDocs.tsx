"use client";
// Demo mode only: the sample client's documents, each shown as the paper it is (a thumbnail of the photo, who it is
// from) with one button that sends it through the normal upload path.
import type { Language } from "@agency/core/contracts";
import { FORM_SPECS } from "@agency/core/contracts";
import { COPY } from "@/lib/upload/copy";
import { DEMO_COPY } from "@/lib/upload/demo-copy";
import { SAMPLE_DOCS, type SampleDoc } from "@/lib/upload/samples";

export function SampleDocs(props: { lang: Language; busy: string | null; onSend: (doc: SampleDoc) => void }) {
  const c = COPY[props.lang];
  const d = DEMO_COPY[props.lang];
  return (
    <section aria-labelledby="sample-h" className="grid gap-3" data-testid="sample-docs">
      <div className="grid gap-1">
        <h2 id="sample-h" className="m-0 text-base font-semibold text-text">{c.sampleH}</h2>
        <p className="m-0 text-sm text-muted">{c.sampleHint}</p>
      </div>
      <ul className="m-0 grid list-none gap-2 p-0">
        {SAMPLE_DOCS.map((doc) => {
          const title = d.sampleTitle(doc.form, doc.from);
          const sending = props.busy === doc.id;
          const spec = FORM_SPECS[doc.form as keyof typeof FORM_SPECS];
          return (
            <li key={doc.id} data-testid="sample-card" data-sample={doc.id} className="flex items-center gap-3 rounded-xl border border-rule bg-surface p-2 pr-3 shadow-sm">
              <div className="h-[4.5rem] w-24 shrink-0 overflow-hidden rounded-lg border border-rule bg-bg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={doc.src} alt="" width={96} height={72} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              </div>
              <div className="grid min-w-0 flex-1 gap-1.5">
                <div className="min-w-0">
                  <p className="m-0 text-sm font-semibold leading-snug text-text">{title}</p>
                  {spec && <p className="m-0 text-xs text-muted">{d.sampleSub(spec.title)}</p>}
                </div>
                <button
                  type="button"
                  aria-label={`${d.sampleSend}: ${title}`}
                  disabled={props.busy !== null}
                  onClick={() => props.onSend(doc)}
                  className="min-h-11 justify-self-start rounded-lg border border-control bg-surface px-3 text-sm font-semibold text-text disabled:opacity-60"
                >
                  {sending ? d.sampleSending : d.sampleSend}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
