// The mock backend (AD-022): stands in for the three server routes until they exist, for the e2e tests and the demo.
//   GET   /api/desk/work?type=          -> { items: WorkItem[] }
//   PATCH /api/desk/work/:id            -> { item: WorkItem }   (work-list fields only; anything else is a 400)
//   GET   /api/desk/details?system=&kind=&id= -> { details }    (a live read through the mock connector)
// Its server state is the work list and nothing else. Details come from ./demo-data.mjs on every read and are never
// written to storage. `fetch` has the same shape as the browser's, so the store client cannot tell it apart.
import { cleanPatch, DeskStoreError, WORK_TYPES } from "./store.mjs";
import { DEMO_TODAY, demoDetails, demoWork, refKey } from "./demo-data.mjs";

export const MOCK_STATE_KEY = "agency-desk:mock-server:v1";

/** The demo clock: the sample day, at the current time of day. */
export const demoNow = () => `${DEMO_TODAY}T${new Date().toISOString().slice(11)}`;

/**
 * @param {{ storage?: Storage | null, now?: () => string, key?: string }} [opts]
 *   storage: where the mock server keeps its work list (sessionStorage in the demo; none in tests, memory only).
 */
export function createMockBackend({ storage = null, now = demoNow, key = MOCK_STATE_KEY } = {}) {
  const details = demoDetails();
  let memory = null;
  const calls = [];

  // With storage, re-read before each request so every frame of the demo sees the others' changes.
  const fresh = () => { if (storage) memory = null; };
  function load() {
    if (memory) return memory;
    try { const raw = storage && storage.getItem(key); if (raw) { memory = JSON.parse(raw); return memory; } } catch { /* fall back to seed */ }
    memory = { items: demoWork() };
    return memory;
  }
  function persist() { try { if (storage) storage.setItem(key, JSON.stringify({ items: memory.items })); } catch { /* demo only */ } }

  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  function handle(method, url, bodyText) {
    const path = url.pathname;
    if (method === "GET" && path === "/api/desk/work") {
      const type = url.searchParams.get("type");
      if (type && !WORK_TYPES.includes(type)) return reply(400, { error: "bad_type" });
      fresh();
      return reply(200, { items: load().items.filter((x) => !type || x.type === type) });
    }
    const m = /^\/api\/desk\/work\/([0-9a-f-]{36})$/.exec(path);
    if (method === "PATCH" && m) {
      let patch;
      try { patch = cleanPatch(JSON.parse(bodyText || "null")); } catch (e) { return reply(400, { error: e instanceof DeskStoreError ? e.code : "bad_patch" }); }
      fresh();
      const item = load().items.find((x) => x.id === m[1]);
      if (!item) return reply(404, { error: "not_found" });
      const stamp = now();
      if (patch.checklist) {
        for (const c of patch.checklist) if (!item.checklist.some((x) => x.id === c.id)) return reply(400, { error: "bad_checklist_id" });
        for (const c of patch.checklist) { const x = item.checklist.find((y) => y.id === c.id); if (x.status !== c.status) { x.status = c.status; x.updatedAt = stamp; } }
      }
      for (const k of ["dueOn", "assignee", "nextStep"]) if (k in patch) item[k] = patch[k];
      if (patch.status && patch.status !== item.status) {
        item.status = patch.status;
        item.closedAt = patch.status === "done" || patch.status === "closed" ? stamp : null;
      }
      persist();
      return reply(200, { item });
    }
    if (method === "GET" && path === "/api/desk/details") {
      const ref = { system: url.searchParams.get("system"), kind: url.searchParams.get("kind") || "", externalId: url.searchParams.get("id") };
      const d = details.get(refKey(ref));
      return d === undefined ? reply(404, { error: "not_found" }) : reply(200, { details: JSON.parse(JSON.stringify(d)) });
    }
    return reply(404, { error: "no_route" });
  }

  return {
    calls,
    /** fetch-compatible entry point. */
    async fetch(input, init = {}) {
      const url = new URL(typeof input === "string" ? input : input.url, "http://desk.local");
      const method = (init.method || "GET").toUpperCase();
      const body = typeof init.body === "string" ? init.body : null;
      let parsed = null; try { parsed = body ? JSON.parse(body) : null; } catch { parsed = body; }
      calls.push({ method, path: url.pathname, query: Object.fromEntries(url.searchParams), body: parsed });
      return handle(method, url, body);
    },
    /** The mock server's state: the work list only. */
    state() { return JSON.parse(JSON.stringify(load())); },
    reset() { memory = null; try { if (storage) storage.removeItem(key); } catch { /* demo only */ } },
  };
}
