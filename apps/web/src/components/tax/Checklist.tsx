// A client's checklist: what is expected and where each one is. Work-list fields only, so any role may see it.
import type { ChecklistItem, Language } from "@agency/core/contracts";
import { COPY, shortDate } from "@/lib/tax-desk/copy";
import s from "./tax.module.css";

export function Checklist({ items, lang }: { items: ChecklistItem[]; lang: Language }) {
  const c = COPY[lang];
  if (items.length === 0) return null;
  return (
    <ul className={s.list} data-testid="checklist">
      {items.map((i) => (
        <li key={i.id} data-item={i.id} data-status={i.status}>
          <b>{i.expected}</b>{i.from ? ` · ${i.from}` : ""}: {c.checklist(i.status, shortDate(lang, i.updatedAt))}
        </li>
      ))}
    </ul>
  );
}
