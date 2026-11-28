// The intake's deps for this server process (AD-031), from the environment:
//   demo (AGENCY_DEMO=1, or not production): the demo office, the memory store and the memory mailer. Turnstile is the
//        real siteverify when TURNSTILE_SECRET is set, else the offline check that accepts only the token
//        Cloudflare's test site keys produce. Nothing leaves the server.
//   production: Postgres (DATABASE_URL), TRANSIT_KEY (base64 of 32 bytes), TURNSTILE_SECRET, RESEND_API_KEY and
//        INTAKE_FROM are all required; without any of them every request is 503 not_configured.
//   APP_ORIGIN (optional): the app's public origin(s), comma separated, accepted as the calculator's own origin.
import { DEFAULT_RATE_SETTINGS } from "@agency/core/quote";
import { parseTransitKey, sealPayload } from "@agency/db";
import { getQuoteOffice } from "../quote/offices.ts";
import { createMemoryRateLimiter } from "../upload/rate-limit.ts";
import { INTAKE_LIMITS, type IntakeDeps } from "./handler.ts";
import { createMemoryMailer, createResendMailer, type MemoryMailer } from "./mailer.ts";
import { createPgIntakeStore } from "./pg-store.ts";
import { createMemoryIntakeStore, DEMO_OFFICE_ID, type IntakeOffice, type MemoryIntakeStore } from "./store.ts";
import { createTurnstileVerifier, demoTurnstileVerifier } from "./turnstile.ts";

type Env = Record<string, string | undefined>;

export class IntakeNotConfigured extends Error {
  constructor() {
    super("quote intake not configured");
    this.name = "IntakeNotConfigured";
  }
}

export const demoAllowed = (env: Env) => env.NODE_ENV !== "production" || env.AGENCY_DEMO === "1";

export interface IntakeRuntime {
  deps: IntakeDeps;
  /** Set in demo mode only: what /api/intake/demo may count. */
  demo: { store: MemoryIntakeStore; mailer: MemoryMailer } | null;
}

const appOrigins = (env: Env): string[] => (env.APP_ORIGIN ?? "").split(",").map((s) => s.trim()).filter(Boolean).flatMap((s) => {
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? [u.origin] : [];
  } catch {
    return [];
  }
});

const rates = (office: IntakeOffice) => getQuoteOffice(office.slug)?.settings ?? DEFAULT_RATE_SETTINGS;

export function demoOffice(): IntakeOffice {
  const d = getQuoteOffice("demo")!;
  return { id: DEMO_OFFICE_ID, slug: d.slug, name: d.name, websites: [], intakeEmail: "quotes@sample-agency.example" };
}

export function createIntakeRuntime(env: Env): IntakeRuntime {
  const limiters = {
    ipLimiter: createMemoryRateLimiter(INTAKE_LIMITS.perIp),
    officeLimiter: createMemoryRateLimiter(INTAKE_LIMITS.perOffice),
  };
  if (demoAllowed(env)) {
    const store = createMemoryIntakeStore({ offices: [demoOffice()], seal: sealPayload });
    const mailer = createMemoryMailer();
    const verifyTurnstile = env.TURNSTILE_SECRET ? createTurnstileVerifier(env.TURNSTILE_SECRET) : demoTurnstileVerifier;
    return { deps: { store, mailer, verifyTurnstile, rates, appOrigins: appOrigins(env), ...limiters }, demo: { store, mailer } };
  }
  const { DATABASE_URL, TRANSIT_KEY, TURNSTILE_SECRET, RESEND_API_KEY, INTAKE_FROM } = env;
  if (!DATABASE_URL || !TRANSIT_KEY || !TURNSTILE_SECRET || !RESEND_API_KEY || !INTAKE_FROM) throw new IntakeNotConfigured();
  let key: Buffer;
  try {
    key = parseTransitKey(TRANSIT_KEY);
  } catch {
    throw new IntakeNotConfigured();
  }
  return {
    deps: {
      store: createPgIntakeStore({ key }),
      mailer: createResendMailer({ apiKey: RESEND_API_KEY, from: INTAKE_FROM }),
      verifyTurnstile: createTurnstileVerifier(TURNSTILE_SECRET),
      rates,
      appOrigins: appOrigins(env),
      ...limiters,
    },
    demo: null,
  };
}

const KEY = Symbol.for("agency-desk.intake.runtime.v1");
type Holder = { [KEY]?: IntakeRuntime | null };

/** This process's runtime (globalThis), or null when the intake is not configured. Other errors throw. */
export function intakeRuntime(): IntakeRuntime | null {
  const g = globalThis as Holder;
  if (g[KEY] === undefined) {
    try {
      g[KEY] = createIntakeRuntime(process.env);
    } catch (e) {
      if (!(e instanceof IntakeNotConfigured)) throw e;
      g[KEY] = null;
    }
  }
  return g[KEY];
}

export const notConfigured = () => Response.json({ error: "not_configured" }, { status: 503, headers: { "Cache-Control": "no-store" } });
