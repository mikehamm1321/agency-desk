// File names for the return's Document Archive: Last_First_W-2_SampleEmployer_2026.pdf. ASCII only (accents
// folded), only [A-Za-z0-9_-.], at most 120 characters, and unique within a set (_2, _3, compared ignoring case).

export const MAX_NAME = 120;
const ISSUER_MAX = 40;

export interface ArchiveNameParts {
  last: string;
  first: string;
  formType: string;
  issuer?: string | null;
  taxYear?: string | number | null;
  /** Extension without the dot; default "pdf". */
  ext?: string;
}

const SPECIAL: Record<string, string> = {
  ß: "ss", ẞ: "SS", æ: "ae", Æ: "AE", œ: "oe", Œ: "OE", ø: "o", Ø: "O", đ: "d", Đ: "D", ł: "l", Ł: "L",
  þ: "th", Þ: "Th", ð: "d", Ð: "D", ı: "i",
};

/** Accents removed and letters outside ASCII spelled out where there is a usual spelling; the rest dropped. */
export function asciiFold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\u0020-\u007e]/g, (c) => SPECIAL[c] ?? " ");
}

/** One name segment: words joined ("Sample Employer" -> "SampleEmployer"), hyphens kept, nothing else. */
export function segment(text: string | number | null | undefined): string {
  if (text === null || text === undefined) return "";
  return asciiFold(String(text))
    .replace(/[^A-Za-z0-9-]+/g, " ")
    .trim()
    .split(/\s+/)
    .join("")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
}

function cut(s: string, n: number): string {
  return s.slice(0, Math.max(0, n)).replace(/-+$/, "");
}

function baseName(p: ArchiveNameParts, room: number): string {
  let last = segment(p.last);
  let first = segment(p.first);
  const form = segment(p.formType) || "Document";
  let issuer = cut(segment(p.issuer), ISSUER_MAX);
  const year = /^\d{4}$/.test(String(p.taxYear ?? "")) ? String(p.taxYear) : "";
  if (!last && !first) last = "Client";
  const join = () => [last, first, form, issuer, year].filter((s) => s !== "").join("_");
  // Too long: shorten the issuer first, then the first name, then the last name.
  for (const shorten of [(n: number) => (issuer = cut(issuer, issuer.length - n)), (n: number) => (first = cut(first, Math.max(1, first.length - n))), (n: number) => (last = cut(last, Math.max(1, last.length - n)))]) {
    const over = join().length - room;
    if (over > 0) shorten(over);
  }
  const name = join();
  return name.length > room ? cut(name, room) : name;
}

function extOf(ext: string | undefined): string {
  const e = (ext ?? "pdf").replace(/^\./, "").toLowerCase();
  if (!/^[a-z0-9]{1,8}$/.test(e)) throw new Error(`bad file extension ${JSON.stringify(ext)}`);
  return e;
}

/**
 * A safe, unique Document Archive file name. `taken` holds names already used in this return (compared ignoring
 * case); the caller adds the result to it.
 */
export function archiveFileName(parts: ArchiveNameParts, taken: Iterable<string> = []): string {
  const ext = extOf(parts.ext);
  const used = new Set([...taken].map((t) => t.toLowerCase()));
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? "" : `_${n}`;
    const base = baseName(parts, MAX_NAME - ext.length - 1 - suffix.length);
    const name = `${base}${suffix}.${ext}`;
    if (!used.has(name.toLowerCase())) return name;
  }
}

/** Names for several files at once, in order, each unique within the set and against `taken`. */
export function archiveFileNames(list: readonly ArchiveNameParts[], taken: Iterable<string> = []): string[] {
  const used = [...taken];
  return list.map((p) => {
    const name = archiveFileName(p, used);
    used.push(name);
    return name;
  });
}
