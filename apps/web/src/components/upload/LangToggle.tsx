"use client";
import type { Language } from "@agency/core/contracts";

export function LangToggle({ lang, label, onChange }: { lang: Language; label: string; onChange: (l: Language) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-full border border-white/40 p-0.5">
      {(["en", "es"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          lang={l}
          onClick={() => onChange(l)}
          className={`min-h-10 min-w-12 rounded-full px-3 text-sm font-semibold ${lang === l ? "bg-white text-ink" : "text-white"}`}
        >
          {l === "en" ? "EN" : "ES"}
        </button>
      ))}
    </div>
  );
}
