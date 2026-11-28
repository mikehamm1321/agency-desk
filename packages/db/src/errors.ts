// Errors the desk functions throw, each with the stable code and HTTP status the API returns (ApiError in
// contracts/common.ts). Database errors are mapped here so no SQL, value or stack ever reaches a response.
import { PostgresError } from "postgres";

export type DeskErrorCode = "not_found" | "invalid_input" | "not_staff" | "office_ambiguous";

const STATUS: Record<DeskErrorCode, number> = { not_found: 404, invalid_input: 400, not_staff: 403, office_ambiguous: 409 };

export class DeskError extends Error {
  readonly code: DeskErrorCode;
  readonly status: number;
  constructor(code: DeskErrorCode) {
    super(code);
    this.name = "DeskError";
    this.code = code;
    this.status = STATUS[code];
  }
}

/**
 * A database error as a DeskError, or null when it is not one the caller caused (connection loss, a bug: a 500).
 * 42501 (permission denied, or a row-level security check refused the row) is `not_found`: a caller never learns
 * whether another office's id exists. Check, unique and foreign-key violations and bad values are `invalid_input`.
 */
export function deskErrorFrom(e: unknown): DeskError | null {
  if (e instanceof DeskError) return e;
  if (!(e instanceof PostgresError)) return null;
  const code = String(e.code ?? "");
  if (code === "42501") return new DeskError("not_found");
  if (code === "23514" || code === "23505" || code === "23503" || code === "23502" || code.startsWith("22")) {
    return new DeskError("invalid_input");
  }
  return null;
}
