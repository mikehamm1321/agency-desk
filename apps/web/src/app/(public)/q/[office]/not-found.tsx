// Unknown office: a plain page in both languages (the not-found UI cannot read ?lang).
import { COPY } from "@/lib/quote/copy";

export default function QuoteNotFound() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="text-2xl font-semibold text-text">{COPY.en.notFoundH}</h1>
      <p className="mt-2 text-muted">{COPY.en.notFoundP}</p>
      <h2 lang="es" className="mt-8 text-xl font-semibold text-text">{COPY.es.notFoundH}</h2>
      <p lang="es" className="mt-2 text-muted">{COPY.es.notFoundP}</p>
    </main>
  );
}
