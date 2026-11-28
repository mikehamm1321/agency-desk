// What a desk page uses (AD-022): open the desk's work list, read each item's details live, and send work-list
// changes back one item at a time. Details are held in this page's memory only and re-read when an item opens.
// UI-only state (open panel, filters, role) may sit in sessionStorage; nothing goes to persistent browser storage.
import { createDeskStore } from "./store.mjs";
import { createMockBackend, demoNow } from "./mock.mjs";
import { refKey } from "./demo-data.mjs";
import { diffPatch } from "./codecs.mjs";

const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
const session = () => { try { return globalThis.sessionStorage || null; } catch { return null; } };

/** "mock" (the demo and tests) unless the page was opened with ?backend=http, which calls the real routes. */
export function backendMode(search = globalThis.location ? globalThis.location.search : "") {
  return new URLSearchParams(search).get("backend") === "http" ? "http" : "mock";
}

/**
 * @param {string} desk "renewals" | "service" | "bills"
 * @param {{ types: string[], lists?: object[], mode?: "mock"|"http" }} opts
 */
export async function openDesk(desk, { types, lists = [], mode = backendMode() }) {
  const mock = mode === "mock" ? createMockBackend({ storage: session(), now: demoNow }) : null;
  const store = createDeskStore(mock ? { fetch: mock.fetch } : {});
  const items = (await Promise.all(types.map((type) => store.listWork({ type })))).flat();

  // Live reads: every reference on the desk's work list, once, into this page's memory.
  const read = new Map(), base = new Map();
  const refs = [...lists, ...items.flatMap((x) => x.refs)];
  const unique = [...new Map(refs.map((r) => [refKey(r), r])).values()];
  await Promise.all(unique.map(async (r) => { try { read.set(refKey(r), await store.readDetails(r)); } catch { read.set(refKey(r), null); } }));

  const byRecord = new Map(items.map((x) => [x.refs[0] && x.refs[0].externalId, x]));
  let queue = Promise.resolve(), lastOpened = null;
  const uiKey = `agency-desk:ui:${desk}`;

  const api = {
    mode,
    store,
    items,
    /** Work items whose first reference is of this kind, with a copy of their details: [{ id, item, details }]. */
    records(kind) {
      return items.filter((x) => x.refs[0] && x.refs[0].kind === kind).map((item) => {
        const id = item.refs[0].externalId, details = clone(read.get(refKey(item.refs[0])));
        base.set(id, clone(details));
        return { id, item, details };
      }).filter((r) => r.details);
    },
    /** Every loaded detail of a kind, from any reference: [{ id, details }]. */
    allOf(kind) {
      return unique.filter((r) => r.kind === kind && read.get(refKey(r))).map((r) => ({ id: r.externalId, details: clone(read.get(refKey(r))) }));
    },
    list(ref) { return clone(read.get(refKey(ref))); },
    workFor(recordId) { return byRecord.get(recordId) || null; },
    /** Send what changed for one record (a codec projection) through updateWork. Returns when it is saved. */
    sync(recordId, want) {
      const item = byRecord.get(recordId); if (!item) return Promise.resolve(null);
      const patch = diffPatch(item, want);
      if (!Object.keys(patch).length) return queue;
      // Optimistic: apply locally so the next diff starts from here; the server's answer replaces it.
      Object.assign(item, { ...patch, checklist: item.checklist.map((c) => { const p = (patch.checklist || []).find((x) => x.id === c.id); return p ? { ...c, status: p.status } : c; }) });
      queue = queue.then(() => store.updateWork(item.id, patch)).then((fresh) => { if (fresh) Object.assign(item, fresh); return fresh; })
        .catch((e) => { api.onError(e); return null; });
      return queue;
    },
    /** Resolves when every change sent so far has been answered. */
    settled() { return queue; },
    /**
     * Call on every render with the record now open. When it changes, its details are read again; `onFresh` gets the
     * new read with this page's own unsaved changes kept (a field is replaced only if this page has not changed it).
     */
    opened(recordId, record, onFresh) {
      if (!recordId || recordId === lastOpened) { if (!recordId) lastOpened = null; return; }
      lastOpened = recordId;
      const item = byRecord.get(recordId); if (!item || !record) return;
      store.readDetails(item.refs[0]).then((fresh) => {
        if (!fresh) return;
        const was = base.get(recordId) || {};
        for (const [k, v] of Object.entries(fresh)) if (JSON.stringify(record[k]) === JSON.stringify(was[k])) record[k] = clone(v);
        base.set(recordId, clone(fresh));
        if (onFresh) onFresh(record);
      }).catch((e) => api.onError(e));
    },
    ui: {
      load(defaults = {}) { try { return { ...defaults, ...JSON.parse(session()?.getItem(uiKey) || "{}") }; } catch { return { ...defaults }; } },
      save(state, keys) { try { session()?.setItem(uiKey, JSON.stringify(Object.fromEntries(keys.map((k) => [k, state[k]])))); } catch { /* UI only */ } },
    },
    /** Start the demo over: the mock server's work list and this desk's UI state. */
    resetDemo() {
      if (mock) mock.reset();
      try { session()?.removeItem(uiKey); } catch { /* UI only */ }
      location.reload();
    },
    onError(e) { console.warn("Not saved:", e && e.code ? e.code : e); },
  };
  return api;
}
