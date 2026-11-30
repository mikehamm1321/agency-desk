// Server only. Signing for demo mode (AGENCY_DEMO=1, or any server that is not a production build), so the demo works
// whichever serverless instance answers: a demo link, the ticks of what a browser sent and the tax desk's sample
// changes travel signed (HMAC-SHA256) instead of sitting in one process's memory. The key is DEMO_SIGNING_SECRET when
// set, else a fixed demo-only constant: fine, because the demo holds only sample data. demoSigner() refuses to run
// anywhere demo mode is off, so nothing signed this way is ever accepted by a real deployment.
import { createHmac, timingSafeEqual } from "node:crypto";

type Env = Record<string, string | undefined>;

/** Demo mode: anywhere but a production build, or a deployment that says AGENCY_DEMO=1 (exactly "1"). */
export function demoAllowed(env: Env): boolean {
  return env.NODE_ENV !== "production" || env.AGENCY_DEMO === "1";
}

/** Demo only. Never a secret: it signs sample data, and only where demo mode is on. */
const DEMO_ONLY_KEY = "agency-desk demo signing key: sample data only, never used outside demo mode";

export class DemoSigningOff extends Error {
  constructor() {
    super("demo signing is off");
    this.name = "DemoSigningOff";
  }
}

export interface DemoSigner {
  /** HMAC-SHA256 of the data for one purpose (each purpose gets its own key), cut to `bytes` bytes. */
  mac(purpose: string, data: Uint8Array, bytes?: number): Buffer;
  /** payload + mac, in base64url (no dots, no padding). */
  seal(purpose: string, payload: Uint8Array): string;
  /** The payload of a sealed value whose mac checks, else null. Never says why. */
  open(purpose: string, sealed: unknown, maxLength?: number): Buffer | null;
}

export const SEAL_MAC_BYTES = 16;

/** The signer for demo mode. Throws DemoSigningOff where demo mode is off. */
export function demoSigner(env: Env = process.env): DemoSigner {
  if (!demoAllowed(env)) throw new DemoSigningOff();
  const secret = env.DEMO_SIGNING_SECRET && env.DEMO_SIGNING_SECRET.length > 0 ? env.DEMO_SIGNING_SECRET : DEMO_ONLY_KEY;
  const keys = new Map<string, Buffer>();
  const keyFor = (purpose: string) => {
    let k = keys.get(purpose);
    if (!k) keys.set(purpose, (k = createHmac("sha256", secret).update(`agency-desk/demo/${purpose}`).digest()));
    return k;
  };
  const mac = (purpose: string, data: Uint8Array, bytes = 32) => createHmac("sha256", keyFor(purpose)).update(data).digest().subarray(0, bytes);
  return {
    mac,
    seal(purpose, payload) {
      return Buffer.concat([payload, mac(purpose, payload, SEAL_MAC_BYTES)]).toString("base64url");
    },
    open(purpose, sealed, maxLength = 8192) {
      if (typeof sealed !== "string" || sealed.length > maxLength || !/^[A-Za-z0-9_-]+$/.test(sealed)) return null;
      const all = Buffer.from(sealed, "base64url");
      if (all.length <= SEAL_MAC_BYTES || all.toString("base64url") !== sealed) return null;
      const payload = all.subarray(0, all.length - SEAL_MAC_BYTES);
      const got = all.subarray(all.length - SEAL_MAC_BYTES);
      return timingSafeEqual(got, mac(purpose, payload, SEAL_MAC_BYTES)) ? Buffer.from(payload) : null;
    },
  };
}

/** A UUID as its 16 bytes, or null. */
export function uuidBytes(id: string): Buffer | null {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? Buffer.from(id.replace(/-/g, ""), "hex") : null;
}

export function bytesUuid(b: Uint8Array): string {
  const h = Buffer.from(b).toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
