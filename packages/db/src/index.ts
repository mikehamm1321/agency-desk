// @agency/db: server-only data access (AD-024). Never import this from client code (a test enforces it).
export { connect, db, disconnect, DbNotConfigured, type Sql, type TxSql } from "./client.ts";
export { asService, asStaff, NotStaffClaims, SessionMismatch, type ServiceJob } from "./tx.ts";
export {
  bearerToken, StaffClaims, TokenConfigMissing, TokenRejected, tokenConfigFromEnv, verifyStaffToken, type TokenConfig,
} from "./auth.ts";
export { DeskError, deskErrorFrom, type DeskErrorCode } from "./errors.ts";
export {
  addChecklistItem, createWork, getWork, listWork, officeForDetails, patchWork, type DetailsRef, type DetailsTarget,
} from "./work.ts";
export * from "./transit.ts";
export * from "./intake.ts";
