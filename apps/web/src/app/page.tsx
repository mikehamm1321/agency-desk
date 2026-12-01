import { connection } from "next/server";
import { DEMO_TOKENS } from "@/lib/upload/demo-data";
import { isDemoMode, SAMPLE_CLIENT } from "@/lib/upload/samples";

// Home. In demo mode (AGENCY_DEMO=1) it lists the parts of the sample office; otherwise it says nothing is set up.
// The upload cards open the sample client's seeded link (/u/<token> sets the upload cookie and goes on to /u/s), with
// a smaller link to the new-client sign-up beside each.
type Part = { href: string; title: string; text: string; lang?: string; also?: { href: string; label: string } };

const SAMPLE_LINK = `/u/${DEMO_TOKENS.valid}`;

const PARTS: Part[] = [
  { href: "/desk/shell.html", title: "Office Desk", text: "The staff home: renewals, service, bills, quote requests and tax documents in one list, most overdue first." },
  { href: "/q/demo", title: "Quote calculator", text: "What a website visitor sees. English and Spanish. Prices are a ballpark computed on the server." },
  { href: "/q/demo?lang=es", title: "Calculadora de cotizaciones", text: "The same calculator in Spanish." },
  {
    href: SAMPLE_LINK,
    title: `Tax document upload, as the sample client ${SAMPLE_CLIENT.name}`,
    text: "What a tax client sees to send W-2s and 1099s from a phone, with a checklist already started and sample documents to send with one tap.",
    also: { href: "/u/new/demo", label: "New client sign-up" },
  },
  {
    href: `${SAMPLE_LINK}?lang=es`,
    title: `Subir documentos de impuestos, como la clienta de muestra ${SAMPLE_CLIENT.name}`,
    text: "Lo mismo en español.",
    lang: "es",
    also: { href: "/u/new/demo?lang=es", label: "Registro de cliente nuevo" },
  },
  { href: "/desk/tax", title: "Tax documents desk", text: "The preparer's check step, the CrossLink data sheet, and the hand-off that deletes our copy." },
];

export default async function Home() {
  await connection();
  const demo = isDemoMode();
  return (
    <main className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="text-2xl font-semibold text-heading">Agency Desk</h1>
      {demo ? (
        <>
          <p className="mt-2 text-muted">
            Demo with a made-up office, &quot;Sample Agency&quot;. Every person and number is made up. Nothing is emailed,
            nothing is kept. The sample documents are read live by Claude when the server has a key, otherwise from a
            recorded read, and the page says which.
          </p>
          <ul className="mt-8 space-y-4">
            {PARTS.map((p) => (
              <li key={p.href} lang={p.lang}>
                <a className="block rounded border border-rule bg-surface p-4 hover:border-gold" href={p.href}>
                  <span className="font-semibold text-heading">{p.title}</span>
                  <span className="mt-1 block text-sm text-muted">{p.text}</span>
                </a>
                {p.also && (
                  <a className="mt-1 inline-block px-1 py-2 text-sm text-muted underline hover:text-heading" href={p.also.href}>{p.also.label}</a>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-2 text-muted">Being built. Nothing here handles real data yet.</p>
      )}
    </main>
  );
}
