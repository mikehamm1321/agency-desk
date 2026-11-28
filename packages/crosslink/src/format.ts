// Value formatting for the sheet: money as printed, tax IDs masked, name and address boxes split into lines.
import { formatCents, parseMoneyToCents } from "@agency/core";

/**
 * A tax ID masked to its last four digits: every earlier digit becomes "*", separators and letters stay
 * ("986-19-1904" -> "***-**-1904", "07-4665634" -> "**-***5634", SSA claim "966-27-1287A" -> "***-**-1287A").
 */
export function maskTin(text: string): string {
  const total = (text.match(/\d/g) ?? []).length;
  let seen = 0;
  return text.trim().replace(/\d/g, (d) => (++seen > total - 4 ? d : "*"));
}

/** Digits of a value, for comparing and for typing a tax ID (CrossLink takes an SSN without dashes). */
export function digitsOf(text: string): string {
  return text.replace(/\D/g, "");
}

/**
 * Replaces every occurrence of a known tax ID's digits inside other text with its masked form. A safety net for
 * text boxes that repeat a tax ID (the SSA claim number is the SSN plus a letter). Only IDs of 9 or more digits.
 */
export function scrubTins(text: string, tins: readonly string[]): string {
  let out = text;
  for (const tin of tins) {
    const d = digitsOf(tin);
    if (d.length < 9) continue;
    const pattern = new RegExp(d.split("").join("[-\\s]?"), "g");
    out = out.replace(pattern, (hit) => maskTin(hit));
  }
  return out;
}

/** Money as printed, with thousands commas and cents: "7678.26" -> "7,678.26". Blank and SSA "NONE" are blank. */
export function formatMoney(text: string): { value: string; typed: string } | null {
  const t = text.trim();
  if (t === "" || /^none$/i.test(t)) return { value: "", typed: "" };
  let cents: number | null;
  try {
    cents = parseMoneyToCents(t);
  } catch {
    return null;
  }
  if (cents === null) return { value: "", typed: "" };
  const value = formatCents(cents).replace("$", "");
  return { value, typed: value.replace(/,/g, "") };
}

export type AddressPart = "name" | "name2" | "street" | "cityState" | "zip";

const CITY_LINE = /^(.+?),?\s+([A-Z]{2})\s+(\d{5}(?:-\d{4})?)$/;

/**
 * Splits a printed name and address box ("name\nstreet\nCity, ST ZIP\nphone") into the lines CrossLink asks for.
 * Returns null when no "City, ST ZIP" line is found, so the caller can show the whole text and mark it.
 */
export function splitAddress(text: string): Record<AddressPart, string> | null {
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l !== "");
  let city = -1;
  for (let i = lines.length - 1; i >= 1; i--) {
    if (CITY_LINE.test(lines[i] ?? "")) { city = i; break; }
  }
  if (city < 1) return null;
  const m = CITY_LINE.exec(lines[city] ?? "") as RegExpExecArray;
  return {
    name: lines[0] ?? "",
    name2: city >= 3 ? lines.slice(1, city - 1).join(" ") : "",
    street: city >= 2 ? (lines[city - 1] ?? "") : "",
    cityState: `${(m[1] ?? "").trim()}, ${m[2] ?? ""}`,
    zip: m[3] ?? "",
  };
}

/** First printed line of a name box: the issuer's display name. */
export function firstLine(text: string | null | undefined): string | null {
  if (typeof text !== "string") return null;
  const line = text.split("\n").map((l) => l.trim()).find((l) => l !== "");
  return line ?? null;
}
