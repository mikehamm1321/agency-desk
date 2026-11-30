// @agency/extract: the form reader (AD-021). Classify pages, read each form twice with Claude, compare, run code
// checks, flag what a preparer must look at. Tests and the replay evaluation run on recorded replies only.
export { READER_MODEL, PROMPT_VERSION, EFFORT, FALLBACK_BETA, MAX_TOKENS_STEPS } from "./model.ts";
export { loadFile, fileHash, isReadable, type ReaderFile, type ReaderMime } from "./files.ts";
export { fields, kindOf, normalizePath, tinFields, type Field, type ReadType, type ReadValues, type Row, type Value, type FieldFlag } from "./values.ts";
export { compareReads, sameValue, isBlank, normalizeText } from "./compare.ts";
export { checkForm, moneyCents, STATE_CODES, type CheckFailure, type CheckName, type CheckResult } from "./checks.ts";
export { SS_WAGE_BASE } from "./wagebase.ts";
export { buildRequest, outputSchema, replyText, structuredCall, type CallContext, type CallResult, type FailReason } from "./call.ts";
export { classify, readForm, readTwice, schemaFor, wireFor, type ReadOptions, type TwiceResult } from "./read.ts";
export { CHECKBOX, fromWire, toWire, wireSchemaFor, type WireValues } from "./wire.ts";
export { extract, contextFrom, type ExtractedDocument, type ExtractOptions, type ExtractResult } from "./pipeline.ts";
export {
  liveTransport, recordingTransport, replayTransport, transportFromEnv, requestKey, loadRecording, saveRecording,
  ReplayMissingError, Recording, RECORDING_FORMAT, RECORDINGS_DIR, SYNTHETIC_DIR,
  type Transport, type ReaderRequest, type RequestMeta, type Purpose,
} from "./transport.ts";
export { withRetry, classifyError, ApiFailure, type RetryOptions } from "./retry.ts";
export { emit, formatLog, defaultLogger, type ReaderLogger } from "./log.ts";
export { usageOf, addUsage, emptyUsage, usd, budgetAllows, PRICES, PRIOR_COST_PER_DOCUMENT, COST_UNITS_PER_USD, type Usage } from "./cost.ts";
export { SYSTEM_PROMPT, boxTable, classifyText, readText } from "./prompts.ts";
export { scoreFile, tally, emptyTally, generalize, TRAP_FIELDS, type FieldScore, type PartScore, type Tally, type ExpectedPart } from "./score.ts";
