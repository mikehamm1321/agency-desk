// The desk store client (AD-022): the only way a desk page reads or changes data.
//
// Agency Desk is not the database. A desk reads its work list (references, statuses, due dates, checklists) and fetches
// a record's details live through a connector when it opens. Details are shown, never stored: this module has no write
// path for them. The only write is `updateWork`, and it refuses anything but the work-list fields below.
//
// Plain ES module with no dependencies, so the legacy desk pages in public/desk can import a byte-identical copy.
// The routes it calls (GET /api/desk/work, PATCH /api/desk/work/:id, GET /api/desk/details) are stood in for by
// ./mock.mjs until the server routes exist.

export const WORK_STATUS = ["open", "waiting_on_client", "waiting_on_carrier", "ready", "done", "closed"];
export const CHECK_STATUS = ["expected", "requested", "received", "checked", "handed_off", "not_needed"];
export const WORK_TYPES = ["renewal", "loss_runs", "application", "quote_request", "service", "agency_bill", "tax_season"];
export const SYSTEMS = ["qqcatalyst", "btis", "carrier", "email", "crosslink", "agency_desk"];
/** The only fields a desk may change on a work item. */
export const PATCH_KEYS = ["status", "dueOn", "assignee", "nextStep", "checklist"];

export class DeskStoreError extends Error {
  /** @param {string} code a stable error code, e.g. "bad_patch", "not_found", "http_500" */
  constructor(code, message) { super(message || code); this.name = "DeskStoreError"; this.code = code; }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (s) => typeof s === "string" && DATE.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));

/**
 * Checks a work-item patch and returns a clean copy, or throws DeskStoreError("bad_patch").
 * Allowed: status, dueOn (YYYY-MM-DD or null), assignee (string or null), nextStep (up to 200 characters or null),
 * checklist: [{ id, status }] (a checklist item's status only).
 */
export function cleanPatch(patch) {
  const fail = (why) => { throw new DeskStoreError("bad_patch", why); };
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) fail("A patch is an object.");
  const out = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (!PATCH_KEYS.includes(k)) fail(`"${k}" is not a work-list field.`);
    if (k === "status") { if (!WORK_STATUS.includes(v)) fail("Unknown status."); out.status = v; }
    else if (k === "dueOn") { if (v !== null && !isDate(v)) fail("dueOn is YYYY-MM-DD or null."); out.dueOn = v; }
    else if (k === "assignee") { if (v !== null && (typeof v !== "string" || !v.trim() || v.length > 120)) fail("assignee is a short name or null."); out.assignee = v; }
    else if (k === "nextStep") { if (v !== null && (typeof v !== "string" || v.length > 200)) fail("nextStep is up to 200 characters or null."); out.nextStep = v; }
    else if (k === "checklist") {
      if (!Array.isArray(v) || v.length > 60) fail("checklist is a list of { id, status }.");
      out.checklist = v.map((c) => {
        if (!c || typeof c !== "object" || Object.keys(c).some((x) => x !== "id" && x !== "status")) fail("A checklist change is { id, status } only.");
        if (typeof c.id !== "string" || !UUID.test(c.id)) fail("Checklist id is a UUID.");
        if (!CHECK_STATUS.includes(c.status)) fail("Unknown checklist status.");
        return { id: c.id, status: c.status };
      });
    }
  }
  if (!Object.keys(out).length) fail("Nothing to change.");
  return out;
}

/** Query string for a details read. */
export function detailsPath(ref) {
  if (!ref || !SYSTEMS.includes(ref.system) || !ref.externalId) throw new DeskStoreError("bad_ref", "A reference needs a system and an id.");
  const q = new URLSearchParams({ system: ref.system, id: ref.externalId });
  if (ref.kind) q.set("kind", ref.kind);
  return `/api/desk/details?${q}`;
}

/**
 * @param {{ fetch?: typeof fetch, base?: string }} [opts] `fetch` defaults to the browser's; the mock backend passes its own.
 */
export function createDeskStore({ fetch: f, base = "" } = {}) {
  const doFetch = f || ((...a) => globalThis.fetch(...a));
  async function call(method, path, body) {
    let res;
    try {
      res = await doFetch(base + path, {
        method,
        headers: body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        credentials: "same-origin",
      });
    } catch { throw new DeskStoreError("offline", "Couldn't reach the office server."); }
    let json = null;
    try { json = await res.json(); } catch { /* an empty or non-JSON body */ }
    if (!res.ok) throw new DeskStoreError((json && json.error) || `http_${res.status}`);
    return json;
  }
  return {
    /** The work list, optionally for one type. Returns WorkItem[]. */
    async listWork({ type } = {}) {
      if (type !== undefined && !WORK_TYPES.includes(type)) throw new DeskStoreError("bad_type");
      const json = await call("GET", `/api/desk/work${type ? `?type=${encodeURIComponent(type)}` : ""}`);
      return Array.isArray(json && json.items) ? json.items : [];
    },
    /** Changes work-list fields only (see cleanPatch). Returns the updated WorkItem. */
    async updateWork(id, patch) {
      if (typeof id !== "string" || !UUID.test(id)) throw new DeskStoreError("bad_id");
      const json = await call("PATCH", `/api/desk/work/${encodeURIComponent(id)}`, cleanPatch(patch));
      return json.item;
    },
    /** A live read through a connector. Show the result; never store it. */
    async readDetails(ref) {
      const json = await call("GET", detailsPath(ref));
      return json ? json.details : null;
    },
  };
}
