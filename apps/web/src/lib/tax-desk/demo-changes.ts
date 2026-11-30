// Server only. The tax desk demo's changes, kept per browser so they survive a change of serverless instance. The
// sample season is rebuilt the same way on any instance (seed.ts, from committed files); what a visitor did on top of
// it (form type chosen, fields confirmed or corrected, checked, handed off) is a short event list in a signed,
// httpOnly cookie, replayed on the seed for every request (session.ts storeFor). Reveals and openings are not state.
// A corrected value is stored in the cookie as typed: that is allowed only because this runs in demo mode on sample
// data (demoSigner refuses anywhere else). Real documents never come here: the real store is the database.
import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { StaffRole } from "@agency/core/contracts";
import { demoSigner } from "../upload/demo-sign.ts";
import type { FormKey, Value } from "./fields.ts";
import type { FieldChange, HandoffRoute } from "./types.ts";

export const CHANGES_COOKIE = "desk_changes";
/** Most browsers keep 4096 bytes per cookie, name and attributes included. */
export const MAX_CHANGES_COOKIE = 3600;
const PURPOSE = "tax-desk-changes/v1";
const MAX_EVENTS = 400;

export type DemoChange =
  | { kind: "form_type"; doc: string; role: StaffRole; at: number; formType: FormKey }
  | { kind: "corrections"; doc: string; role: StaffRole; at: number; changes: FieldChange[] }
  | { kind: "checked"; doc: string; role: StaffRole; at: number }
  | { kind: "handoff"; doc: string; role: StaffRole; at: number; route: HandoffRoute };

type Env = Record<string, string | undefined>;

const KINDS = ["form_type", "corrections", "checked", "handoff"] as const;
const ROLES: StaffRole[] = ["owner", "preparer", "agent", "front_desk"];

/** The sealed cookie value for these changes. */
export function encodeChanges(changes: DemoChange[], env: Env = process.env): string {
  const rows = changes.map((c) => {
    const base = [KINDS.indexOf(c.kind), c.doc, ROLES.indexOf(c.role), c.at];
    if (c.kind === "form_type") return [...base, c.formType];
    if (c.kind === "corrections") return [...base, c.changes.map((x) => ("confirm" in x ? [x.path] : [x.path, x.value]))];
    if (c.kind === "handoff") return [...base, c.route];
    return base;
  });
  return demoSigner(env).seal(PURPOSE, deflateRawSync(Buffer.from(JSON.stringify(rows), "utf8")));
}

/** The changes in a cookie value; none when it is missing, tampered or not readable. Shapes are checked again by the store. */
export function decodeChanges(value: string | null | undefined, env: Env = process.env): DemoChange[] {
  if (!value) return [];
  try {
    const packed = demoSigner(env).open(PURPOSE, value, 8192);
    if (!packed) return [];
    const rows: unknown = JSON.parse(inflateRawSync(packed, { maxOutputLength: 64 * 1024 }).toString("utf8"));
    if (!Array.isArray(rows) || rows.length > MAX_EVENTS) return [];
    const out: DemoChange[] = [];
    for (const r of rows) {
      if (!Array.isArray(r)) return [];
      const [k, doc, roleIdx, at, extra] = r as [unknown, unknown, unknown, unknown, unknown];
      const kind = KINDS[k as number];
      const role = ROLES[roleIdx as number];
      if (!kind || !role || typeof doc !== "string" || typeof at !== "number" || !Number.isFinite(at)) return [];
      if (kind === "form_type" && typeof extra === "string") out.push({ kind, doc, role, at, formType: extra as FormKey });
      else if (kind === "handoff" && typeof extra === "string") out.push({ kind, doc, role, at, route: extra as HandoffRoute });
      else if (kind === "checked") out.push({ kind, doc, role, at });
      else if (kind === "corrections" && Array.isArray(extra)) {
        const changes = extra.map((x: unknown) => (Array.isArray(x) && typeof x[0] === "string"
          ? (x.length === 1 ? { path: x[0], confirm: true as const } : { path: x[0], value: x[1] as Value })
          : null));
        if (changes.some((x) => x === null)) return [];
        out.push({ kind, doc, role, at, changes: changes as FieldChange[] });
      } else return [];
    }
    return out;
  } catch {
    return [];
  }
}

/** The Set-Cookie for these changes, on the desk's path like its role and language cookies. */
export function changesCookie(value: string, requestUrl: string): string {
  const secure = new URL(requestUrl).protocol === "https:" ? "; Secure" : "";
  return `${CHANGES_COOKIE}=${value}; Path=/desk/tax; HttpOnly; SameSite=Strict; Max-Age=43200${secure}`;
}
