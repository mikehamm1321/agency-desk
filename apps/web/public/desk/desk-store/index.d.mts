// Types for the desk store (AD-022). The shapes follow packages/core/src/contracts/work.ts.
type WorkStatus = "open" | "waiting_on_client" | "waiting_on_carrier" | "ready" | "done" | "closed";
type CheckStatus = "expected" | "requested" | "received" | "checked" | "handed_off" | "not_needed";
export interface WorkRef { system: string; kind: string; externalId: string; url?: string }
export interface ChecklistItem { id: string; expected: string; from: string | null; status: CheckStatus; updatedAt: string }
export interface WorkItem {
  id: string; type: string; status: WorkStatus; label: string; language: "en" | "es"; dueOn: string | null;
  assignee: string | null; nextStep: string | null; refs: WorkRef[]; checklist: ChecklistItem[];
  amountDueCents: number | null; createdAt: string; closedAt: string | null;
}
/** The only change a desk may make: work-list fields, and a checklist item's status. */
export interface WorkPatch {
  status?: WorkStatus; dueOn?: string | null; assignee?: string | null; nextStep?: string | null;
  checklist?: { id: string; status: CheckStatus }[];
}
export declare const PATCH_KEYS: readonly string[];
export declare const WORK_STATUS: readonly WorkStatus[];
export declare const CHECK_STATUS: readonly CheckStatus[];
export declare const WORK_TYPES: readonly string[];
export declare const MOCK_STATE_KEY: string;
export declare const DEMO_TODAY: string;
export declare const LISTS: Record<"paymentHistory" | "inbox" | "appetite", WorkRef>;
export declare class DeskStoreError extends Error { code: string; constructor(code: string, message?: string) }
export declare function cleanPatch(patch: unknown): WorkPatch;
export declare function refKey(ref: WorkRef): string;
export interface DeskStore {
  listWork(opts?: { type?: string }): Promise<WorkItem[]>;
  updateWork(id: string, patch: WorkPatch): Promise<WorkItem>;
  readDetails(ref: WorkRef): Promise<unknown>;
}
export declare function createDeskStore(opts?: { fetch?: typeof fetch; base?: string }): DeskStore;
export interface MockCall { method: string; path: string; query: Record<string, string>; body: unknown }
export interface MockBackend {
  calls: MockCall[];
  fetch(input: string | { url: string }, init?: { method?: string; body?: unknown }): Promise<Response>;
  state(): { items: WorkItem[] };
  reset(): void;
}
export declare function createMockBackend(opts?: { storage?: Storage | null; now?: () => string; key?: string }): MockBackend;
export declare function demoNow(): string;
export declare function demoDetails(): Map<string, unknown>;
export declare function demoWork(): WorkItem[];
export declare function backendMode(search?: string): "mock" | "http";
export declare function openDesk(desk: string, opts: { types: string[]; lists?: WorkRef[]; mode?: "mock" | "http" }): Promise<unknown>;
type Projection = { status?: WorkStatus; dueOn?: string | null; assignee?: string | null; nextStep?: string | null; checks?: Record<string, CheckStatus | { on: string | null }> };
interface Codec { checklist: string[] | ((record: never) => string[]); project(record: never): Projection; apply(...args: never[]): unknown }
export declare const codecs: {
  bill: Codec; cert: Codec; notice: Codec; change: Codec; renewal: Codec; lead: Codec;
  diffPatch(item: WorkItem, want: Projection): WorkPatch;
  checksOf(item: WorkItem): Record<string, { id: string; status: CheckStatus; on: string | null; from: string | null }>;
  keysFor(names: string[]): string[];
  formatCents(cents: number): string;
  parseCents(text: string): number | null;
};
