// AD-024: verifyStaffToken with tokens signed here, by a test HS256 secret and by test key pairs served as a JWKS.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { exportJWK, generateKeyPair, SignJWT, UnsecuredJWT, type CryptoKey, type JWTPayload } from "jose";
import { TokenConfigMissing, TokenRejected, tokenConfigFromEnv, verifyStaffToken, type TokenConfig } from "../src/auth.ts";

const SECRET = "test-secret-for-agency-desk-only-0123456789abcdef";
const SUB = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const SUPABASE_URL = "https://sample-project.supabase.example";
const now = () => Math.floor(Date.now() / 1000);
const base = (): JWTPayload => ({
  sub: SUB, role: "authenticated", aal: "aal2", aud: "authenticated", session_id: "s-1",
  email: "staff@example.test", user_metadata: { name: "Sample" }, app_metadata: { provider: "email" },
  iat: now(), exp: now() + 600,
});

const hs = (payload: JWTPayload, secret = SECRET, header: Record<string, unknown> = {}) =>
  new SignJWT(payload).setProtectedHeader({ alg: "HS256", typ: "JWT", ...header }).sign(new TextEncoder().encode(secret));

const bearer = (t: string) => `Bearer ${t}`;
const rejected = async (p: Promise<unknown>) => {
  try { await p; return "accepted"; } catch (e) { return e instanceof TokenRejected ? "rejected" : `other: ${(e as Error).name}`; }
};

describe("verifyStaffToken: HS256 secret", () => {
  const cfg: TokenConfig = { jwtSecret: SECRET };

  it("accepts a valid token and keeps only the claims the database needs", async () => {
    const claims = await verifyStaffToken(bearer(await hs(base())), cfg);
    expect(claims).toEqual({ sub: SUB, role: "authenticated", aal: "aal2", aud: "authenticated", session_id: "s-1", iat: expect.any(Number), exp: expect.any(Number) });
    expect(claims).not.toHaveProperty("email");
    expect(claims).not.toHaveProperty("user_metadata");
  });

  it("returns aal1 for a password-only session (the routes refuse it)", async () => {
    expect((await verifyStaffToken(bearer(await hs({ ...base(), aal: "aal1" })), cfg)).aal).toBe("aal1");
  });

  it("accepts an audience list that includes authenticated", async () => {
    expect((await verifyStaffToken(bearer(await hs({ ...base(), aud: ["authenticated", "other"] })), cfg)).sub).toBe(SUB);
  });

  const bad: Array<[string, () => Promise<string>]> = [
    ["expired", () => hs({ ...base(), iat: now() - 7200, exp: now() - 60 })],
    ["no exp", () => { const p = base(); delete p.exp; return hs(p); }],
    ["wrong audience", () => hs({ ...base(), aud: "anon" })],
    ["no audience", () => { const p = base(); delete p.aud; return hs(p); }],
    ["missing sub", () => { const p = base(); delete p.sub; return hs(p); }],
    ["sub not a user id", () => hs({ ...base(), sub: "admin" })],
    ["anon role", () => hs({ ...base(), role: "anon" })],
    ["service_role", () => hs({ ...base(), role: "service_role" })],
    ["anonymous sign-in", () => hs({ ...base(), is_anonymous: true })],
    ["no aal", () => { const p = base(); delete p.aal; return hs(p); }],
    ["unknown aal", () => hs({ ...base(), aal: "aal3" })],
    ["signed with another secret", () => hs(base(), "another-secret-of-enough-length-0123456789")],
    ["not yet valid", () => hs({ ...base(), nbf: now() + 600 })],
    ["alg none", async () => new UnsecuredJWT(base()).encode()],
    ["alg none with a signature", async () => { const [, p, s] = (await hs(base())).split("."); return `${Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url")}.${p}.${s}`; }],
    ["HS512", () => new SignJWT(base()).setProtectedHeader({ alg: "HS512" }).sign(new TextEncoder().encode(SECRET))],
    ["tampered payload", async () => { const [h, , s] = (await hs(base())).split("."); return `${h}.${Buffer.from(JSON.stringify({ ...base(), sub: "6f1d2c3b-4a5e-4f60-8a7b-1c2d3e4f5a6b" })).toString("base64url")}.${s}`; }],
  ];
  for (const [what, make] of bad) {
    it(`rejects: ${what}`, async () => {
      expect(await rejected(verifyStaffToken(bearer(await make()), cfg))).toBe("rejected");
    });
  }

  it("checks the issuer when SUPABASE_URL is set", async () => {
    const withIss = { ...cfg, supabaseUrl: SUPABASE_URL + "/" };
    expect((await verifyStaffToken(bearer(await hs({ ...base(), iss: `${SUPABASE_URL}/auth/v1` })), withIss)).sub).toBe(SUB);
    expect(await rejected(verifyStaffToken(bearer(await hs({ ...base(), iss: "https://other.supabase.example/auth/v1" })), withIss))).toBe("rejected");
    expect(await rejected(verifyStaffToken(bearer(await hs(base())), withIss))).toBe("rejected");
  });

  it("rejects missing or malformed Authorization headers", async () => {
    const t = await hs(base());
    for (const h of [null, undefined, "", "Bearer", "Bearer ", t, `Basic ${t}`, `Bearer ${t} extra`, `Bearer ${t}.x`, `Bearer ${"a".repeat(9000)}.b.c`]) {
      expect(await rejected(verifyStaffToken(h, cfg)), String(h).slice(0, 20)).toBe("rejected");
    }
  });

  it("in production, refuses to run without SUPABASE_URL (so the issuer is always checked)", async () => {
    const iss = bearer(await hs({ ...base(), iss: `${SUPABASE_URL}/auth/v1` }));
    const prod = tokenConfigFromEnv({ NODE_ENV: "production", SUPABASE_JWT_SECRET: SECRET });
    await expect(verifyStaffToken(iss, prod)).rejects.toBeInstanceOf(TokenConfigMissing);
    const prodWithUrl = tokenConfigFromEnv({ NODE_ENV: "production", SUPABASE_JWT_SECRET: SECRET, SUPABASE_URL });
    expect((await verifyStaffToken(iss, prodWithUrl)).sub).toBe(SUB);
    expect(await rejected(verifyStaffToken(bearer(await hs(base())), prodWithUrl))).toBe("rejected");
    // Outside production the issuer check stays optional (tests, local runs).
    expect((await verifyStaffToken(iss, tokenConfigFromEnv({ NODE_ENV: "test", SUPABASE_JWT_SECRET: SECRET }))).sub).toBe(SUB);
  });

  it("refuses to run without a key, or with a secret too short to be real", async () => {
    const t = bearer(await hs(base()));
    await expect(verifyStaffToken(t, {})).rejects.toBeInstanceOf(TokenConfigMissing);
    await expect(verifyStaffToken(t, { jwtSecret: "short" })).rejects.toBeInstanceOf(TokenConfigMissing);
  });
});

describe("verifyStaffToken: JWKS (asymmetric keys)", () => {
  let server: Server;
  let url: string;
  let es: { privateKey: CryptoKey; publicKey: CryptoKey };
  let rs: { privateKey: CryptoKey; publicKey: CryptoKey };
  let other: { privateKey: CryptoKey; publicKey: CryptoKey };
  let esJwk: Record<string, unknown>;

  beforeAll(async () => {
    es = await generateKeyPair("ES256", { extractable: true });
    rs = await generateKeyPair("RS256", { extractable: true });
    other = await generateKeyPair("ES256", { extractable: true });
    esJwk = { ...(await exportJWK(es.publicKey)), kid: "es-1", alg: "ES256", use: "sig" };
    const keys = [esJwk, { ...(await exportJWK(rs.publicKey)), kid: "rs-1", alg: "RS256", use: "sig" }];
    server = createServer((_req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ keys })); });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/auth/v1/.well-known/jwks.json`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const sign = (payload: JWTPayload, key: CryptoKey, alg: "ES256" | "RS256", kid: string) =>
    new SignJWT(payload).setProtectedHeader({ alg, kid, typ: "JWT" }).sign(key);

  it("accepts ES256 and RS256 tokens signed by a published key", async () => {
    const cfg = { jwksUrl: url };
    expect((await verifyStaffToken(bearer(await sign(base(), es.privateKey, "ES256", "es-1")), cfg)).sub).toBe(SUB);
    expect((await verifyStaffToken(bearer(await sign(base(), rs.privateKey, "RS256", "rs-1")), cfg)).sub).toBe(SUB);
    expect((await verifyStaffToken(bearer(await sign({ ...base(), aal: "aal1" }, es.privateKey, "ES256", "es-1")), cfg)).aal).toBe("aal1");
  });

  it("rejects bad tokens the same way", async () => {
    const cfg = { jwksUrl: url };
    const cases = [
      await sign(base(), other.privateKey, "ES256", "es-1"), // a key that is not published
      await sign({ ...base(), exp: now() - 60, iat: now() - 7200 }, es.privateKey, "ES256", "es-1"),
      await sign({ ...base(), aud: "anon" }, es.privateKey, "ES256", "es-1"),
      await sign(Object.fromEntries(Object.entries(base()).filter(([k]) => k !== "sub")), es.privateKey, "ES256", "es-1"),
      new UnsecuredJWT(base()).encode(),
      await hs(base()), // HS256 while only the JWKS is configured
      // Algorithm confusion: HS256 "signed" with the public key as the shared secret.
      await hs(base(), JSON.stringify(esJwk), { kid: "es-1" }),
    ];
    for (const t of cases) expect(await rejected(verifyStaffToken(bearer(t), cfg))).toBe("rejected");
  });

  it("with both keys configured, each token is checked against the key its algorithm needs", async () => {
    const cfg = { jwksUrl: url, jwtSecret: SECRET };
    expect((await verifyStaffToken(bearer(await hs(base())), cfg)).sub).toBe(SUB);
    expect((await verifyStaffToken(bearer(await sign(base(), es.privateKey, "ES256", "es-1")), cfg)).sub).toBe(SUB);
    expect(await rejected(verifyStaffToken(bearer(await sign(base(), other.privateKey, "ES256", "es-1")), cfg))).toBe("rejected");
  });

  it("rejects when the JWKS cannot be fetched", async () => {
    const t = bearer(await sign(base(), es.privateKey, "ES256", "es-1"));
    expect(await rejected(verifyStaffToken(t, { jwksUrl: "http://127.0.0.1:9/jwks.json" }))).toBe("rejected");
  });
});
