// Rate limits for the public upload routes. In memory for now (one server process); the interface is async so a
// shared limiter (database or KV) can replace it later without touching the handlers. Keys are IP addresses or token
// hashes, never raw tokens.

export interface RateLimiter {
  /** Counts one hit for the key; false when the key is over its limit for the current window. */
  take(key: string): Promise<boolean>;
}

export interface Limit {
  limit: number;
  windowMs: number;
}

/** Per IP: uploads. Per link: uploads. Per IP: new-client requests. */
export const LIMITS = {
  uploadPerIp: { limit: 60, windowMs: 10 * 60 * 1000 },
  uploadPerLink: { limit: 40, windowMs: 10 * 60 * 1000 },
  newClientPerIp: { limit: 5, windowMs: 60 * 60 * 1000 },
} as const satisfies Record<string, Limit>;

const MAX_KEYS = 50_000;

export function createMemoryRateLimiter({ limit, windowMs }: Limit, now: () => number = Date.now): RateLimiter {
  const hits = new Map<string, { start: number; count: number }>();
  return {
    async take(key) {
      const t = now();
      if (hits.size > MAX_KEYS) for (const [k, v] of hits) if (t - v.start >= windowMs) hits.delete(k);
      const h = hits.get(key);
      if (!h || t - h.start >= windowMs) {
        hits.set(key, { start: t, count: 1 });
        return true;
      }
      h.count += 1;
      return h.count <= limit;
    },
  };
}

/**
 * The client address for rate limiting: x-vercel-forwarded-for, else the first x-forwarded-for entry, else
 * x-real-ip, else one shared bucket. This trusts the platform proxy (Vercel) to set or overwrite these headers;
 * a server reached directly lets the client choose them. The in-memory limiters are per process and are replaced
 * by the shared limiter (database or KV, same RateLimiter interface) before production.
 */
export function clientIp(headers: Headers): string {
  const pick = (v: string | null | undefined) => {
    const t = v?.trim();
    return t && t.length <= 64 ? t : null;
  };
  return pick(headers.get("x-vercel-forwarded-for")?.split(",")[0])
    ?? pick(headers.get("x-forwarded-for")?.split(",")[0])
    ?? pick(headers.get("x-real-ip"))
    ?? "unknown";
}

export interface DailyCap {
  /** Counts one use for today (UTC); false when today's uses are spent. */
  take(now: Date): boolean;
}

/** A per-process cap per UTC day (the demo reader's live reads, demo-read.ts). */
export function createDailyCap(limit: number): DailyCap {
  let day = "";
  let used = 0;
  return {
    take(now) {
      const d = now.toISOString().slice(0, 10);
      if (d !== day) { day = d; used = 0; }
      if (used >= limit) return false;
      used += 1;
      return true;
    },
  };
}
