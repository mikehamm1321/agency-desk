import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Agency Desk", template: "%s · Agency Desk" },
  description: "Office desk, quote calculator and tax document upload for an independent agency.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

// <html lang>: the proxy (src/proxy.ts) decides it on the server for the public pages (/q, /u) and passes it in the
// x-agency-lang request header; everything else (the desk) is English. The pages' inline script
// (components/quote/HtmlLang.tsx) still corrects it for the upload link's own language. suppressHydrationWarning is
// for that one attribute only; it does not reach the children.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = (await headers()).get("x-agency-lang") === "es" ? "es" : "en";
  return (
    <html lang={lang} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
