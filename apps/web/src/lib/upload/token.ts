// Upload link tokens. A token is 32 random bytes in base64url (43 characters); only its SHA-256 hash (hex) is ever
// stored or compared. The raw token lives in the client's link and nowhere else: never log it, never store it,
// never put it in an error. Server only (node:crypto).
import { createHash, randomBytes } from "node:crypto";

/** What a token may look like before it is hashed. Anything else is refused the same way as an unknown link. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{32,128}$/;

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** SHA-256 of the token, lowercase hex (64 characters). The database keeps the same 32 bytes as bytea. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function isTokenShape(token: unknown): token is string {
  return typeof token === "string" && TOKEN_SHAPE.test(token);
}

/** The hash of a well-formed token, or null. Callers treat null exactly like a link that no longer works. */
export function tokenHashOf(token: unknown): string | null {
  return isTokenShape(token) ? hashToken(token) : null;
}
