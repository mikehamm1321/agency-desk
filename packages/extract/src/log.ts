// Reader logging. Only ids, timing, token usage, stop reasons and flag counts are ever written: never a request
// body, base64 data, a read value, a name or a tax ID. Fields are filtered here, so a careless caller cannot leak.

export interface ReaderLogger {
  log(line: string): void;
}

/** String fields that may be logged, and the only characters their values may hold. */
const STRING_FIELDS = new Set([
  "event", "purpose", "key", "model", "servedBy", "stopReason", "reason", "formType", "errorClass", "mode",
  "status", "source",
]);
const SAFE_STRING = /^[A-Za-z0-9_:-]{0,40}$/;

export type LogFields = Record<string, string | number | boolean | null | undefined>;

/** One JSON line. Unknown string fields and unsafe strings become "[redacted]"; numbers are rounded to integers. */
export function formatLog(event: string, fields: LogFields): string {
  const out: Record<string, string | number | boolean | null> = { event: safeString("event", event) };
  for (const [k, v] of Object.entries(fields)) {
    if (!/^[A-Za-z][A-Za-z0-9]{0,30}$/.test(k) || v === undefined) continue;
    if (typeof v === "number") out[k] = Number.isFinite(v) ? Math.round(v) : null;
    else if (typeof v === "string") out[k] = safeString(k, v);
    else out[k] = v;
  }
  return JSON.stringify(out);
}

/** Five or more digits in a row, dashes allowed between them: the shape of a tax ID or an account number. */
const DIGIT_RUN = /\d[\d-]{3,}\d/;

function safeString(key: string, value: string): string {
  if (key === "key") return /^k_[0-9a-f]{12}$/.test(value) ? value : "[redacted]";
  return STRING_FIELDS.has(key) && SAFE_STRING.test(value) && !DIGIT_RUN.test(value) ? value : "[redacted]";
}

export function emit(logger: ReaderLogger | undefined, event: string, fields: LogFields = {}): void {
  if (!logger) return;
  logger.log(formatLog(event, fields));
}

/** Short key prefix for logs: enough to find the recording, nothing about the content. */
export function shortKey(key: string): string {
  return `k_${key.slice(0, 12)}`;
}

/** The default logger: silent unless EXTRACT_LOG=1, then stderr. */
export function defaultLogger(): ReaderLogger | undefined {
  return process.env.EXTRACT_LOG === "1" ? { log: (line) => process.stderr.write(`${line}\n`) } : undefined;
}
