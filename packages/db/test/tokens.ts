// Test tokens (AD-024): Supabase-shaped access tokens signed with a test HS256 secret. Shared by the db tests and
// tests/e2e/api, which cannot resolve jose on their own. Never used outside tests.
import { SignJWT, UnsecuredJWT, type JWTPayload } from "jose";

export type { JWTPayload };
export const nowSecs = () => Math.floor(Date.now() / 1000);

/** A staff session's claims for a user id: aal2, aud authenticated, valid for ten minutes, with overrides. */
export const staffPayload = (sub: string, over: JWTPayload = {}): JWTPayload =>
  ({ sub, role: "authenticated", aal: "aal2", aud: "authenticated", iat: nowSecs(), exp: nowSecs() + 600, ...over });

export const signHs256 = (payload: JWTPayload, secret: string) =>
  new SignJWT(payload).setProtectedHeader({ alg: "HS256", typ: "JWT" }).sign(new TextEncoder().encode(secret));

/** An `alg: none` token. */
export const unsigned = (payload: JWTPayload) => new UnsecuredJWT(payload).encode();
