// A client's name parts for file names, from the work list's label ("Last, First"; without a comma the last word is
// the last name). Pure.
export function splitName(label: string): { last: string; first: string } {
  const t = label.trim().replace(/\s+/g, " ");
  const comma = t.indexOf(",");
  if (comma >= 0) return { last: t.slice(0, comma).trim(), first: t.slice(comma + 1).trim() };
  const i = t.lastIndexOf(" ");
  return i < 0 ? { last: t, first: "" } : { last: t.slice(i + 1), first: t.slice(0, i) };
}
