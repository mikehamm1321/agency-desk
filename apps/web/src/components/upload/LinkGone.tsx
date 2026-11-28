// One page for every link that does not work (unknown, expired, revoked, used up): the same words in English and
// Spanish, with nothing that says which case it was.
import { COPY } from "@/lib/upload/copy";

export function LinkGone() {
  return (
    <main className="mx-auto max-w-md px-4 py-16" data-testid="link-gone">
      <h1 className="text-2xl font-semibold text-text">{COPY.en.goneH}</h1>
      <p className="mt-2 text-muted">{COPY.en.goneP}</p>
      <h2 lang="es" className="mt-8 text-xl font-semibold text-text">{COPY.es.goneH}</h2>
      <p lang="es" className="mt-2 text-muted">{COPY.es.goneP}</p>
    </main>
  );
}

export function OfficeGone() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-2xl font-semibold text-text">{COPY.en.officeGoneH}</h1>
      <p className="mt-2 text-muted">{COPY.en.officeGoneP}</p>
      <h2 lang="es" className="mt-8 text-xl font-semibold text-text">{COPY.es.officeGoneH}</h2>
      <p lang="es" className="mt-2 text-muted">{COPY.es.officeGoneP}</p>
    </main>
  );
}
