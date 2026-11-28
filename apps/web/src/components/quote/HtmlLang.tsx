"use client";
// Puts the page's language on <html lang> before the first paint, and remembers it in the language cookie.
// Used by both public pages (the calculator and the tax upload). The language is chosen on the server
// (pageLanguage in lib/quote/copy.ts); the root layout cannot see ?lang= or which page it wraps, so the page itself
// sets it: an inline script that runs while the HTML is parsed, before anything below it is drawn, then an effect
// that keeps it in step when the visitor switches language.
import type { Language } from "@agency/core/contracts";
import { useEffect, useState } from "react";
import { LANG_COOKIE } from "@/lib/quote/copy";

const ONE_YEAR = 60 * 60 * 24 * 365;

export function HtmlLang({ lang }: { lang: Language }) {
  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      const secure = location.protocol === "https:" ? "; secure" : "";
      document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=${ONE_YEAR}; samesite=lax${secure}`;
    } catch {
      // cookies blocked (for example inside a third-party frame): ?lang= and Accept-Language still work
    }
  }, [lang]);
  // The server's choice, kept as rendered: the script never changes after the first render. "en" or "es" only.
  const [value] = useState(lang === "es" ? "es" : "en");
  return (
    <script
      // React runs no inline script it renders in the browser; this one only matters in the server HTML.
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: `document.documentElement.lang="${value}"` }}
    />
  );
}
