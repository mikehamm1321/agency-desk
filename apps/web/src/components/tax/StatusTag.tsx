// A document's status as a small tag.
import type { DocumentStatus, Language } from "@agency/core/contracts";
import type { z } from "zod";
import { COPY } from "@/lib/tax-desk/copy";
import s from "./tax.module.css";

type Status = z.infer<typeof DocumentStatus>;
const TONE: Partial<Record<Status, string>> = { needs_check: s.tagWarn, manual: s.tagBlock, checked: s.tagOk, handed_off: s.tagOk };

export function StatusTag({ status, lang }: { status: Status; lang: Language }) {
  return <span className={`${s.tag} ${TONE[status] ?? ""}`} data-status={status}>{COPY[lang].status[status]}</span>;
}
