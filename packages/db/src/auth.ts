// Staff sign-in tokens (AD-024): verifies a Supabase access token and returns the claims asStaff runs under.
// Two key setups, as Supabase offers them: asymmetric signing keys published at SUPABASE_JWKS_URL (ES256, RS256), and
// the legacy shared secret SUPABASE_JWT_SECRET (HS256). Either or both may be set; the token's own `alg` picks which,
// and a token can only ever be checked against the key type its algorithm needs. `alg: none` is never accepted.
// Nothing here logs a token or a claim.
import { createRemoteJWKSet, jwtVerify, type JWSAlgorithm, type JWTVerifyGetKey } from "jose";
import { z } from "zod";

const ASYMMETRIC: JWSAlgorithm[] = ["ES256", "RS256"];
const MAX_TOKEN_CHARS = 8192;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * What a verified staff token carries into the database (request.jwt.claims). Only these keys are kept: the policies
 * read `sub` (auth.uid()) and `aal` (two-step sign-in); user and app metadata never reach the database session.
 */
export const StaffClaims = z.object({
  sub: z.string().regex(UUID),
  role: z.literal("authenticated"),
  aal: z.enum(["aal1", "aal2"]),
  aud: z.union([z.string(), z.array(z.string())]).optional(),
  exp: z.number().int().optional(),
  iat: z.number().int().optional(),
  iss: z.string().optional(),
  session_id: z.string().max(100).optional(),
}).strip();
export type StaffClaims = z.infer<typeof StaffClaims>;

export interface TokenConfig {
  /** SUPABASE_JWT_SECRET: the project's legacy HS256 secret. */
  jwtSecret?: string;
  /** SUPABASE_JWKS_URL: https://<project>.supabase.co/auth/v1/.well-known/jwks.json */
  jwksUrl?: string;
  /** SUPABASE_URL: when set, the token's issuer must be <SUPABASE_URL>/auth/v1. */
  supabaseUrl?: string;
  /** Refuse to verify anything unless supabaseUrl is set (production: NODE_ENV=production). */
  requireIssuer?: boolean;
  /** Clock for tests. */
  currentDate?: Date;
}

export function tokenConfigFromEnv(env: Record<string, string | undefined> = process.env): TokenConfig {
  return {
    jwtSecret: env.SUPABASE_JWT_SECRET || undefined,
    jwksUrl: env.SUPABASE_JWKS_URL || undefined,
    supabaseUrl: env.SUPABASE_URL || undefined,
    requireIssuer: env.NODE_ENV === "production",
  };
}

/** The token is missing, malformed, expired, for someone else, or not a signed-in staff session. */
export class TokenRejected extends Error {
  constructor() {
    super("session_required");
    this.name = "TokenRejected";
  }
}

/** Neither SUPABASE_JWKS_URL nor SUPABASE_JWT_SECRET is set (or the secret is too short to be real), or SUPABASE_URL
 * is missing in production. */
export class TokenConfigMissing extends Error {
  constructor() {
    super("token verification is not configured");
    this.name = "TokenConfigMissing";
  }
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
function remoteKeys(url: string) {
  let set = jwksCache.get(url);
  if (!set) {
    set = createRemoteJWKSet(new URL(url), { timeoutDuration: 5000, cooldownDuration: 30_000, cacheMaxAge: 600_000 });
    jwksCache.set(url, set);
  }
  return set;
}

/** The token from an Authorization header value ("Bearer <jwt>"), or null. */
export function bearerToken(header: string | null | undefined): string | null {
  if (!header || header.length > MAX_TOKEN_CHARS + 16) return null;
  const m = /^Bearer[ ]+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*)$/.exec(header.trim());
  return m ? m[1]! : null;
}

/**
 * Verifies a Supabase access token from an Authorization header value and returns its staff claims.
 * Checks: signature (HS256 with the secret, or ES256/RS256 from the JWKS), `exp` present and not passed,
 * `aud` = authenticated, `iss` when SUPABASE_URL is set, `sub` a user id, `role` = authenticated, not an anonymous
 * sign-in, and `aal` present. aal1 tokens verify (the caller decides; the routes refuse them and RLS sees nothing).
 * Throws TokenRejected for any bad token and TokenConfigMissing when no key is configured.
 */
export async function verifyStaffToken(bearer: string | null | undefined, config: TokenConfig = tokenConfigFromEnv()): Promise<StaffClaims> {
  const secret = config.jwtSecret && config.jwtSecret.length >= 32 ? new TextEncoder().encode(config.jwtSecret) : null;
  const jwks = config.jwksUrl ? remoteKeys(config.jwksUrl) : null;
  if (!secret && !jwks) throw new TokenConfigMissing();
  if (config.requireIssuer && !config.supabaseUrl) throw new TokenConfigMissing();

  const token = bearerToken(bearer);
  if (!token) throw new TokenRejected();

  const algorithms: JWSAlgorithm[] = [...(secret ? ["HS256"] : []), ...(jwks ? ASYMMETRIC : [])];
  const getKey: JWTVerifyGetKey = async (header, input) => {
    if (header.alg === "HS256" && secret) return secret;
    if (jwks && ASYMMETRIC.includes(header.alg)) return jwks(header, input);
    throw new TokenRejected();
  };

  let payload: unknown;
  try {
    ({ payload } = await jwtVerify(token, getKey, {
      algorithms,
      audience: "authenticated",
      issuer: config.supabaseUrl ? `${config.supabaseUrl.replace(/\/+$/, "")}/auth/v1` : undefined,
      requiredClaims: ["exp", "sub"],
      clockTolerance: 5,
      currentDate: config.currentDate,
    }));
  } catch {
    throw new TokenRejected();
  }
  if (!payload || typeof payload !== "object" || (payload as { is_anonymous?: unknown }).is_anonymous === true) {
    throw new TokenRejected();
  }
  const claims = StaffClaims.safeParse(payload);
  if (!claims.success) throw new TokenRejected();
  return claims.data;
}
