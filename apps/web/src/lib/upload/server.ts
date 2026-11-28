// The upload store and limiters the routes and pages use. Until the Supabase store exists (AD-041, lead), the only
// store is the in-memory one seeded with the demo office, and it runs only off production or with AGENCY_DEMO=1: a
// real deployment never serves demo links. Anywhere else uploadDeps() throws UploadNotConfigured, and every upload
// page answers "This link no longer works..." and every upload route 503 { error: "not_configured" }.
// The lead replaces the body of createUploadDeps; nothing else needs to change.
import { createMemoryRateLimiter, LIMITS } from "./rate-limit.ts";
import { createMemoryStore } from "./memory-store.ts";
import type { UploadDeps } from "./handler.ts";

export class UploadNotConfigured extends Error {
  constructor() {
    super("upload store not configured");
    this.name = "UploadNotConfigured";
  }
}

type Env = Record<string, string | undefined>;

export function demoAllowed(env: Env): boolean {
  return env.NODE_ENV !== "production" || env.AGENCY_DEMO === "1";
}

export function createUploadDeps(env: Env): UploadDeps {
  if (!demoAllowed(env)) throw new UploadNotConfigured();
  return {
    store: createMemoryStore({ seedDemo: true }),
    ipLimiter: createMemoryRateLimiter(LIMITS.uploadPerIp),
    linkLimiter: createMemoryRateLimiter(LIMITS.uploadPerLink),
    newClientLimiter: createMemoryRateLimiter(LIMITS.newClientPerIp),
  };
}

const KEY = Symbol.for("agency-desk.upload.deps.v1");
type Holder = { [KEY]?: UploadDeps };

/** Shared by the pages and routes of one server process (globalThis). Throws UploadNotConfigured. */
export function uploadDeps(): UploadDeps {
  const g = globalThis as Holder;
  g[KEY] ??= createUploadDeps({ NODE_ENV: process.env.NODE_ENV, AGENCY_DEMO: process.env.AGENCY_DEMO });
  return g[KEY];
}

/** uploadDeps(), or null when no store is configured. Other errors still throw. */
export function tryUploadDeps(): UploadDeps | null {
  try {
    return uploadDeps();
  } catch (e) {
    if (e instanceof UploadNotConfigured) return null;
    throw e;
  }
}

export const notConfigured = () => Response.json({ error: "not_configured" }, { status: 503, headers: { "Cache-Control": "no-store" } });
