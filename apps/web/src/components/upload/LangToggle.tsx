"use client";
import type { Language } from "@agency/core/contracts";

const NAMES: Record<Language, string> = { en: "English", es: "Español" };

/** English / Español, each named in its own language. At least 44px each way, on the ink header. */
export function LangToggle({ lang, label, onChange }: { lang: Language; label: string; onChange: (l: Language) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 rounded-full border border-white/70 p-0.5">
      {(["en", "es"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          lang={l}
          onClick={() => onChange(l)}
          className={`min-h-11 min-w-11 rounded-full px-3 text-sm font-semibold ${lang === l ? "bg-white text-ink" : "text-white"}`}
        >
          {NAMES[l]}
        </button>
      ))}
    </div>
  );
}
