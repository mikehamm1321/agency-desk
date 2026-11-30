import { connection } from "next/server";

// Home. In demo mode (AGENCY_DEMO=1) it lists the parts of the sample office; otherwise it says nothing is set up.
const PARTS = [
  { href: "/desk/shell.html", title: "Office Desk", text: "The staff home: renewals, service, bills, quote requests and tax documents in one list, most overdue first." },
  { href: "/q/demo", title: "Quote calculator", text: "What a website visitor sees. English and Spanish. Prices are a ballpark computed on the server." },
  { href: "/q/demo?lang=es", title: "Calculadora de cotizaciones", text: "The same calculator in Spanish." },
  { href: "/u/new/demo", title: "Tax document upload", text: "What a new tax client sees to send W-2s and 1099s from a phone." },
  { href: "/desk/tax", title: "Tax documents desk", text: "The preparer's check step, the CrossLink data sheet, and the hand-off that deletes our copy." },
];

export default async function Home() {
  await connection();
  const demo = process.env.AGENCY_DEMO === "1";
  return (
    <main className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="text-2xl font-semibold text-ink">Agency Desk</h1>
      {demo ? (
        <>
          <p className="mt-2 text-muted">
            Demo with a made-up office, &quot;Sample Agency&quot;. Every person and number is made up. Nothing is emailed,
            nothing is kept, and the form reader uses recorded sample answers.
          </p>
          <ul className="mt-8 space-y-4">
            {PARTS.map((p) => (
              <li key={p.href}>
                <a className="block rounded border border-rule bg-surface p-4 hover:border-gold" href={p.href}>
                  <span className="font-semibold text-ink">{p.title}</span>
                  <span className="mt-1 block text-sm text-muted">{p.text}</span>
                </a>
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
