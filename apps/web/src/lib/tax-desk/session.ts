// Server only. Who is at the desk and which store answers them. Until staff sign-in exists (Supabase Auth, two-step),
// the role is a sample choice kept in a cookie and every role works on the in-memory sample season: the lead swaps
// sessionFrom and storeFor for the real session and the Supabase store. The default role is the narrowest one.
import type { Language, StaffRole } from "@agency/core/contracts";
import { mockStoreFor } from "./mock.ts";
import { TaxDeskError, type Actor, type TaxDeskStore } from "./types.ts";

export const ROLE_COOKIE = "desk_role";
export const LANG_COOKIE = "desk_lang";
/** Which sample season this browser works on (tests set their own, so they never share changes). */
export const MOCK_COOKIE = "desk_mock";

export const SAMPLE_STAFF: Record<StaffRole, Actor> = {
  owner: { staffId: "00000000-0000-4000-8000-000000000401", name: "Olivia Owner", role: "owner" },
  preparer: { staffId: "00000000-0000-4000-8000-000000000402", name: "Ana Preparer", role: "preparer" },
  agent: { staffId: "00000000-0000-4000-8000-000000000403", name: "Alex Agent", role: "agent" },
  front_desk: { staffId: "00000000-0000-4000-8000-000000000404", name: "Frank Front", role: "front_desk" },
};
export const ROLES = Object.keys(SAMPLE_STAFF) as StaffRole[];

export interface DeskSession {
  actor: Actor;
  lang: Language;
  mockKey: string;
}

export type CookieSource = { get(name: string): { value: string } | undefined };

/** Cookies from a Cookie header, for route handlers. */
export function cookiesFromHeader(header: string | null): CookieSource {
  const map = new Map<string, string>();
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    const k = part.slice(0, i).trim();
    if (!map.has(k)) {
      try {
        map.set(k, decodeURIComponent(part.slice(i + 1).trim()));
      } catch {
        // A malformed cookie is ignored.
      }
    }
  }
  return { get: (name) => (map.has(name) ? { value: map.get(name) as string } : undefined) };
}

export function isRole(v: unknown): v is StaffRole {
  return typeof v === "string" && (ROLES as string[]).includes(v);
}

export function sessionFrom(cookies: CookieSource): DeskSession {
  const role = cookies.get(ROLE_COOKIE)?.value;
  const lang = cookies.get(LANG_COOKIE)?.value === "es" ? "es" : "en";
  const mock = cookies.get(MOCK_COOKIE)?.value ?? "";
  return {
    actor: { ...SAMPLE_STAFF[isRole(role) ? role : "front_desk"] },
    lang,
    mockKey: /^[A-Za-z0-9_-]{8,64}$/.test(mock) ? mock : "default",
  };
}

type Env = Record<string, string | undefined>;

/**
 * Whether the sample sign-in and the in-memory sample season may run: never on a real deployment. Only outside a
 * production build, or where the deployment says AGENCY_DEMO=1 (exactly "1"). Until the lead's real session and store
 * exist, every other server shows "Sign-in is not set up yet" and answers 503 not_configured.
 */
export function sampleAllowed(env: Env = process.env): boolean {
  return env.NODE_ENV !== "production" || env.AGENCY_DEMO === "1";
}

/** The store for this session, or TaxDeskError "not_configured" where the sample may not run. */
export async function storeFor(session: DeskSession, env: Env = process.env): Promise<TaxDeskStore> {
  if (!sampleAllowed(env)) throw new TaxDeskError("not_configured");
  return mockStoreFor(session.mockKey);
}
