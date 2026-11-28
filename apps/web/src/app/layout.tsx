import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Agency Desk", template: "%s · Agency Desk" },
  description: "Office desk, quote calculator and tax document upload for an independent agency.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

// <html lang> starts as English (the desk is English only). The public pages choose their language on the server
// for each request (?lang=, the language cookie, then Accept-Language; lib/quote/copy.ts pageLanguage) and set it
// here before the first paint with an inline script (components/quote/HtmlLang.tsx): a layout cannot read ?lang= or
// know which page it wraps. suppressHydrationWarning is for that one attribute only; it does not reach the children.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
