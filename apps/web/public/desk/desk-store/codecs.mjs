// How each desk's records map onto work-list fields (AD-022).
//
// A desk record (an invoice, a certificate request, a renewal file) is the record's details, read live, plus a few
// work-list fields. `project(record)` says what the work list should hold; `apply(record, item)` puts the work list
// back onto freshly read details. Nothing else about a record is kept.
//
// A projection is { status?, dueOn?, assignee?, nextStep?, checks? } where checks maps a checklist key to either a
// checklist status, or { on: "YYYY-MM-DD" | null } for a dated milestone (reached on that day, or not reached).
// Checklist keys are the item's `expected` value, with "#2", "#3"... for repeats, in checklist order.

export const dayOf = (iso) => (iso ? String(iso).slice(0, 10) : null);

/** @returns {Record<string, { id: string, status: string, on: string|null, from: string|null }>} */
export function checksOf(item) {
  const seen = {}, out = {};
  for (const c of (item && item.checklist) || []) {
    const n = (seen[c.expected] = (seen[c.expected] || 0) + 1);
    out[n === 1 ? c.expected : `${c.expected}#${n}`] = { id: c.id, status: c.status, on: dayOf(c.updatedAt), from: c.from };
  }
  return out;
}

/** Keys for a list of names in order, matching checksOf: ["mvr", "mvr"] -> ["mvr", "mvr#2"]. */
export function keysFor(names) {
  const seen = {};
  return names.map((x) => { const n = (seen[x] = (seen[x] || 0) + 1); return n === 1 ? x : `${x}#${n}`; });
}

const reached = (c) => !!c && c.status !== "expected";
const reachedOn = (c) => (reached(c) ? c.on || undefined : undefined);

/** The checklist status a projection asks for, given the current one. Dated milestones flip between "requested" and
 * "received" when touched again on a later day, so the server stamps the new day. */
export function nextCheckStatus(cur, want) {
  if (typeof want === "string") return want;
  if (!want || !want.on) return "expected";
  if (cur.status === "expected") return "requested";
  if (cur.on && want.on > cur.on) return cur.status === "requested" ? "received" : "requested";
  return cur.status;
}

/** The smallest patch that turns `item` into what `want` describes; {} when nothing changed. */
export function diffPatch(item, want) {
  const patch = {};
  for (const k of ["status", "dueOn", "assignee", "nextStep"]) {
    if (want[k] !== undefined && want[k] !== item[k]) patch[k] = want[k];
  }
  if (want.checks) {
    const cur = checksOf(item), list = [];
    for (const [key, w] of Object.entries(want.checks)) {
      const c = cur[key]; if (!c) continue;
      const next = nextCheckStatus(c, w);
      if (next !== c.status) list.push({ id: c.id, status: next });
    }
    if (list.length) patch.checklist = list;
  }
  return patch;
}

/* ===== Money in nextStep text (integer cents only) ===== */
export function formatCents(cents) {
  const neg = cents < 0, s = String(Math.abs(Math.trunc(cents))).padStart(3, "0");
  const whole = s.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}$${whole}.${s.slice(-2)}`;
}
export function parseCents(text) {
  const m = /^(-)?\$(\d{1,3}(?:,\d{3})*|\d+)\.(\d{2})$/.exec(String(text || "").trim());
  if (!m) return null;
  const v = Number(m[2].replace(/,/g, "") + m[3]);
  return Number.isSafeInteger(v) ? (m[1] ? -v : v) : null;
}

/* ===== Bills to pay: one agency-bill invoice ===== */
// The bills desk keeps its work in maps keyed by invoice; `w` is { reviewed, approval, payment, rejected, filed }.
const PAID = /^Paid (\S+) on (\d{4}-\d{2}-\d{2}), confirmation (.+), approved by (.+)$/;
const APPROVED = /^Approved by (.+): send (\S+)$/;
const REJECTED = /^Rejected by ([^:]+): (.+)$/;
const FILED = /^Filed by (.+) as a direct bill/;
export const bill = {
  checklist: ["invoice"],
  project(w) {
    if (w.payment) {
      const p = w.payment;
      return { status: "done", assignee: p.by, checks: { invoice: "handed_off" },
        nextStep: `Paid ${formatCents(p.amountCents)} on ${p.date}, confirmation ${p.ref}, approved by ${p.approvedBy}` };
    }
    if (w.rejected) return { status: "closed", assignee: w.rejected.by, checks: { invoice: "not_needed" }, nextStep: `Rejected by ${w.rejected.by}: ${w.rejected.reason}` };
    if (w.filed) return { status: "closed", assignee: w.filed.by, checks: { invoice: "not_needed" }, nextStep: `Filed by ${w.filed.by} as a direct bill, no payment needed` };
    if (w.approval) return { status: "ready", assignee: w.approval.by, checks: { invoice: "checked" }, nextStep: `Approved by ${w.approval.by}: send ${formatCents(w.approval.netCents)}` };
    return { status: "open", assignee: null, checks: { invoice: w.reviewed ? "checked" : "received" }, nextStep: w.reviewed ? "Reviewed. Waiting for the owner to approve" : null };
  },
  apply(item) {
    const w = { reviewed: false, approval: null, payment: null, rejected: null, filed: null };
    const inv = checksOf(item).invoice, step = item.nextStep || "";
    let m;
    if (item.status === "done" && (m = PAID.exec(step))) {
      const amountCents = parseCents(m[1]);
      w.payment = { ref: m[3], date: m[2], by: item.assignee || m[4], approvedBy: m[4], amountCents };
      w.approval = { by: m[4], netCents: amountCents, ack: [] };
      w.reviewed = true;
    } else if (item.status === "closed" && (m = REJECTED.exec(step))) {
      w.rejected = { reason: m[2], note: "", by: m[1], at: dayOf(item.closedAt) || "" };
    } else if (item.status === "closed" && (m = FILED.exec(step))) {
      w.filed = { by: m[1] };
    } else if (item.status === "ready" && (m = APPROVED.exec(step))) {
      w.approval = { by: m[1], netCents: parseCents(m[2]), ack: [] };
      w.reviewed = true;
    } else {
      w.reviewed = !!inv && inv.status === "checked";
    }
    return w;
  },
};

/* ===== Service desk ===== */
export const cert = {
  checklist: ["certificate"],
  project(k) { return { status: k.issuedOn ? "done" : "open", checks: { certificate: { on: k.issuedOn || null } } }; },
  apply(k, item) {
    const c = checksOf(item).certificate;
    k.issuedOn = item.status === "done" ? reachedOn(c) || dayOf(item.closedAt) || undefined : undefined;
    return k;
  },
};

const NOTICE_STEPS = { first: "first_notice", call: "call", final: "final_notice", cancelled: "cancelled_notice", extra: "extra_reminder" };
export const notice = {
  checklist: [...Object.values(NOTICE_STEPS), "payment_claimed"],
  project(n) {
    const checks = { payment_claimed: { on: n.paidClaimOn || null } };
    for (const [step, key] of Object.entries(NOTICE_STEPS)) {
      const days = (n.steps || []).filter((s) => s.step === step).map((s) => s.on).sort();
      checks[key] = { on: days.length ? days[days.length - 1] : null };
    }
    return { status: n.closed === "saved" ? "done" : n.closed === "lost" ? "closed" : "open", checks };
  },
  apply(n, item) {
    const cs = checksOf(item);
    n.steps = Array.isArray(n.steps) ? n.steps : [];
    for (const [step, key] of Object.entries(NOTICE_STEPS)) {
      const on = reachedOn(cs[key]);
      if (on && !n.steps.some((s) => s.step === step && s.on >= on)) n.steps.push({ step, on, how: "recorded on the work list" });
    }
    n.steps.sort((a, b) => a.on.localeCompare(b.on));
    n.paidClaimOn = reachedOn(cs.payment_claimed);
    if (item.status === "done" || item.status === "closed") {
      n.closed = item.status === "done" ? "saved" : "lost";
      n.closedOn = dayOf(item.closedAt) || n.closedOn;
      if (n.closed === "lost") n.closedNote = n.closedNote || "The client chose to let it cancel.";
    } else { delete n.closed; delete n.closedOn; delete n.closedNote; }
    return n;
  },
};

const CHANGE_STATUS = { new: "open", need_info: "waiting_on_client", sent: "waiting_on_carrier", received: "ready", done: "done" };
const CHANGE_DATES = { sentOn: "sent_to_carrier", lastContactOn: "carrier_followup", receivedOn: "endorsement_received", doneOn: "endorsement_checked", askedClientOn: "client_asked", toldOn: "client_told" };
export const change = {
  checklist: Object.values(CHANGE_DATES),
  project(e) {
    const checks = {};
    for (const [field, key] of Object.entries(CHANGE_DATES)) checks[key] = { on: e[field] || null };
    return { status: CHANGE_STATUS[e.status] || "open", checks };
  },
  apply(e, item) {
    const cs = checksOf(item);
    e.status = Object.keys(CHANGE_STATUS).find((k) => CHANGE_STATUS[k] === item.status) || e.status;
    for (const [field, key] of Object.entries(CHANGE_DATES)) e[field] = reachedOn(cs[key]);
    return e;
  },
};

/* ===== Renewals desk ===== */
const TASK_TO_CHECK = { not_started: "expected", waiting: "requested", owed: "received", done: "checked" };
/** A renewal file: its decision and its checklist (one item per task, in the order the details list them). */
export const renewal = {
  checklist: (c) => c.tasks.map((t) => t.type),
  taskKeys: (tasks) => keysFor(tasks.map((t) => t.type)),
  project(c) {
    // Once applied, each task read from the details carries its checklist key; a task added on this page has none
    // and is not on the work list (adding a checklist item needs a server route; see the AD-022 report).
    const keyed = c.tasks.some((t) => t.key), keys = renewal.taskKeys(c.tasks), checks = {};
    c.tasks.forEach((t, i) => {
      const key = keyed ? t.key : keys[i]; if (!key) return;
      checks[key] = t.status === "done" && t.result === "skipped" ? "not_needed" : TASK_TO_CHECK[t.status] || "expected";
    });
    return { nextStep: c.decision === "renew" ? "Decided: renew as offered" : c.decision === "reshop" ? "Decided: re-shop" : null, checks };
  },
  /** `quoteFor(task)` may return a quote read from the mailbox for a task that is done. */
  apply(c, item, quoteFor = () => null) {
    c.decision = item.nextStep === "Decided: renew as offered" ? "renew" : item.nextStep === "Decided: re-shop" ? "reshop" : c.decision === "reshop" && c.nonRenewed ? "reshop" : null;
    const cs = checksOf(item);
    // Tasks the details list in order; they line up with the checklist the work list was seeded with.
    renewal.taskKeys(c.tasks).forEach((key, i) => {
      const t = c.tasks[i], w = cs[key]; t.key = key;
      if (!w) return;
      const was = TASK_TO_CHECK[t.status] || "expected";
      if (w.status === "not_needed") { if (!(t.status === "done" && t.result === "skipped")) Object.assign(t, { status: "done", result: "skipped" }); return; }
      if (w.status === was && !(t.status === "done" && t.result === "skipped")) return;
      if (w.status === "expected") { t.status = "not_started"; delete t.result; delete t.sentOn; delete t.receivedOn; }
      else if (w.status === "requested") { t.status = "waiting"; t.sentOn = w.on || t.sentOn; delete t.result; }
      else if (w.status === "received") { t.status = "owed"; t.receivedOn = w.on || t.receivedOn; }
      else {
        const q = quoteFor(t);
        t.status = "done"; t.doneOnWorkList = true; t.receivedOn = w.on || t.receivedOn;
        if (q) { t.result = "quoted"; t.quote = q; } else if (!t.result || t.result === "skipped") t.result = "received";
      }
    });
    return c;
  },
};

const LEAD_STATUS = { new: "open", contacted: "waiting_on_client", working: "ready", closed: "closed" };
/** A website quote request. `s` is the desk's lead state: { status, on } or undefined while new. */
export const lead = {
  checklist: ["reply"],
  project(s) {
    const status = (s && s.status) || "new";
    return { status: LEAD_STATUS[status] || "open", checks: { reply: { on: status === "new" ? null : (s && s.on) || null } } };
  },
  apply(item) {
    const status = Object.keys(LEAD_STATUS).find((k) => LEAD_STATUS[k] === item.status) || "new";
    if (status === "new") return undefined;
    return { status, on: checksOf(item).reply?.on || dayOf(item.closedAt) || null };
  },
};

/* ===== Quote requests desk (AD-033): website and phone requests from the intake ===== */
// The intake (AD-031) makes one quote_request work item per request: label = the person's name, topic = the insurance
// line in plain English (AD-034), a reference to the request (agency_desk / quote_request) and, once the office mailbox
// has it, the delivery (email / intake_delivery).
// The request itself (contact, answers) went to that mailbox; the desk shows only these work-list fields.
const WEEKDAY = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();
const addDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const isWeekend = (day) => WEEKDAY(day) === 0 || WEEKDAY(day) === 6;
/** The day itself if it is a weekday, else the Monday after. */
export function businessDayOf(day) { let d = day; while (isWeekend(d)) d = addDays(d, 1); return d; }
/** `n` business days after `day` (n >= 0). */
export function addBusinessDays(day, n) { let d = businessDayOf(day); for (let i = 0; i < n; i++) { d = addDays(d, 1); while (isWeekend(d)) d = addDays(d, 1); } return d; }
/** Business days from `from` to `to`: positive when `to` is later, negative when it has passed, 0 on the same day. */
export function businessDaysBetween(from, to) {
  if (from === to) return 0;
  const sign = to > from ? 1 : -1, [a, b] = sign > 0 ? [from, to] : [to, from];
  let n = 0;
  for (let d = addDays(a, 1); d <= b; d = addDays(d, 1)) if (!isWeekend(d)) n++;
  return sign * n;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDay = (day) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;
const QUOTE_STATE = { open: "new", waiting_on_client: "called_back", ready: "quoted", closed: "closed", done: "closed", waiting_on_carrier: "called_back" };
export const quote = {
  /** What the desk shows for one work item, as of `now` (an ISO time). Work-list fields only. */
  view(item, now) {
    const today = dayOf(now), refs = item.refs || [];
    const request = refs.find((r) => r.system === "agency_desk" && r.kind === "quote_request") || null;
    const delivery = refs.find((r) => r.system === "email" && r.kind === "intake_delivery") || null;
    // A clock that is behind the record (the frozen sample day) reads as "just received".
    const t = Date.parse(item.createdAt), n = Date.parse(now);
    const ageMin = Number.isFinite(t) && Number.isFinite(n) ? Math.max(0, Math.round((n - t) / 60000)) : 0;
    const received = Number.isFinite(t) && dayOf(item.createdAt) < today ? dayOf(item.createdAt) : today;
    return {
      id: item.id, name: item.label, topic: item.topic || null, language: item.language === "es" ? "es" : "en", state: QUOTE_STATE[item.status] || "new",
      status: item.status, delivered: !!delivery, deliveryRef: delivery ? delivery.externalId : null, requestRef: request ? request.externalId : null,
      ageMin, receivedOn: received, assignee: item.assignee, nextStep: item.nextStep, dueOn: item.dueOn,
    };
  },
  /** Days of slack for the home brief, or null when nothing is due. New requests are due the business day they came in. */
  slack(item, now) {
    const v = quote.view(item, now), today = dayOf(now);
    if (v.state === "new") return businessDaysBetween(today, businessDayOf(v.receivedOn));
    if (v.state === "called_back" && v.dueOn) return businessDaysBetween(today, v.dueOn);
    return null;
  },
  /**
   * The work-list change for a desk action, on `on` (YYYY-MM-DD):
   *   called_back { nextStep }: waiting on the client, follow up in 2 business days
   *   quoted: ready, closed: closed, assign { by }: the person who takes it
   */
  project(action, { on, nextStep, by } = {}) {
    if (action === "called_back") {
      const step = String(nextStep || "").trim().slice(0, 200) || "Called back. Waiting on the client";
      return { status: "waiting_on_client", nextStep: step, dueOn: addBusinessDays(on, 2), checks: { reply: { on } } };
    }
    if (action === "quoted") return { status: "ready", nextStep: `Quoted ${shortDay(on)}. Waiting on the client's decision`, dueOn: null, checks: { reply: { on } } };
    if (action === "closed") return { status: "closed", dueOn: null };
    if (action === "assign") return { assignee: by };
    throw new Error(`Unknown quote request action: ${action}`);
  },
};

export const CODECS = { bill, cert, notice, change, renewal, lead, quote };
