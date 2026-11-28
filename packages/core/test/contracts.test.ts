import { describe, expect, it } from "vitest";
import {
  FORM_SPECS, FORM_TYPES_READ, readSchemaFor, Classification, QuoteIntake, QuoteAnswers, UsPhone,
  DeskSummaryMessage, TaxDocumentView, UploadStart,
} from "../src/index.ts";

const uuid = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

describe("tax form specs", () => {
  it.each(FORM_TYPES_READ)("%s has unique box and group keys and a read schema", (type) => {
    const spec = FORM_SPECS[type];
    const keys = spec.boxes.map((x) => x.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const g of spec.groups) {
      const gk = g.boxes.map((x) => x.key);
      expect(new Set(gk).size).toBe(gk.length);
      expect(keys).not.toContain(g.key);
    }
    expect(spec.type).toBe(type);
    expect(() => readSchemaFor(type)).not.toThrow();
  });

  it("covers the launch set", () => {
    expect(FORM_TYPES_READ.sort()).toEqual(
      ["1095-A", "1098", "1098-E", "1098-T", "1099-DIV", "1099-G", "1099-INT", "1099-K", "1099-MISC", "1099-NEC", "1099-R", "ID", "SSA-1099", "W-2"].sort(),
    );
  });

  const blankW2 = () => {
    const spec = FORM_SPECS["W-2"];
    const boxes: Record<string, string | boolean | null> = Object.fromEntries(spec.boxes.map((x) => [x.key, x.kind === "checkbox" ? false : null]));
    return {
      formType: "W-2", taxYear: "2026", corrected: false,
      boxes,
      groups: { box12: [{ code: "D", amount: "1,500.00" }], box14a: [], box14b: [{ code: "101" }], states: [{ state: "CA", stateId: "123-4567-8", box16: "52,340.18", box17: "2,100.00", box18: null, box19: null, locality: null }] },
      unreadable: [],
    };
  };

  it("accepts a complete W-2 read and requires every box to be present", () => {
    const schema = readSchemaFor("W-2");
    const read = blankW2();
    read.boxes.box1 = "52,340.18";
    expect(schema.safeParse(read).success).toBe(true);
    const missing = blankW2() as { boxes: Record<string, unknown> };
    delete missing.boxes.box2;
    expect(schema.safeParse(missing).success).toBe(false);
  });

  it("rejects unknown boxes, wrong form type and more group rows than the form has", () => {
    const schema = readSchemaFor("W-2");
    expect(schema.safeParse({ ...blankW2(), boxes: { ...blankW2().boxes, box99: "1" } }).success).toBe(false);
    expect(schema.safeParse({ ...blankW2(), formType: "1099-NEC" }).success).toBe(false);
    const tooMany = blankW2();
    tooMany.groups.box12 = Array.from({ length: 5 }, () => ({ code: "D", amount: "1" }));
    expect(schema.safeParse(tooMany).success).toBe(false);
  });

  it("follows the tax year 2026 boxes", () => {
    const keys = (t: (typeof FORM_TYPES_READ)[number]) => [
      ...FORM_SPECS[t].boxes.map((x) => x.key),
      ...FORM_SPECS[t].groups.map((g) => g.key),
    ];
    const groupBoxes = (t: (typeof FORM_TYPES_READ)[number], g: string) => FORM_SPECS[t].groups.find((x) => x.key === g)?.boxes ?? [];
    expect(keys("W-2")).toEqual(expect.arrayContaining(["box14a", "box14b"]));
    expect(keys("W-2")).not.toContain("box14");
    expect(keys("1099-NEC")).toEqual(expect.arrayContaining(["box1a", "box1b", "box1c", "box1d"]));
    expect(keys("1099-NEC")).not.toContain("box1");
    expect(keys("1099-INT")).toEqual(expect.arrayContaining(["payerRtn", "fatca"]));
    expect(keys("1099-MISC")).toEqual(expect.arrayContaining(["box13a", "box13b", "box14", "fatca"]));
    expect(keys("1099-MISC")).not.toContain("box13");
    expect(FORM_SPECS["1099-MISC"].boxes.find((x) => x.key === "box14")?.label).toBe("Overtime compensation");
    expect(keys("1099-R")).toEqual(expect.arrayContaining(["box7a", "box7b", "box7c", "box7d", "box8a", "box8b"]));
    expect(keys("1099-R")).not.toEqual(expect.arrayContaining(["box7"]));
    expect(keys("1099-G")).toContain("box10");
    expect(groupBoxes("1099-G", "states").map((x) => `${x.key}:${x.box}`)).toEqual(["state:11a", "stateId:11b", "box12:12"]);
    expect(groupBoxes("1099-K", "states").map((x) => `${x.key}:${x.box}`)).toEqual(["box6:6", "stateId:7", "state:8"]);
    expect(keys("1099-K")).toEqual(expect.arrayContaining(["box1c", "box1d", "filerPse", "filerEpf", "transactionsPaymentCard", "transactionsThirdParty", "pseNameAndPhone"]));
    expect(keys("1095-A")).toEqual(expect.arrayContaining(["recipientDob", "spouseName", "spouseTin", "spouseDob", "coveredIndividuals", "months"]));
    expect(FORM_SPECS["1095-A"].boxes.find((x) => x.key === "recipientAddress")?.box).toBe("12-15");
    for (const [t, g] of [["W-2", "box14b"], ["1099-NEC", "box1c"], ["1099-MISC", "box13b"], ["1099-K", "box1d"]] as const) {
      const spec = FORM_SPECS[t].groups.find((x) => x.key === g);
      expect(spec?.max, `${t} ${g}`).toBe(2);
      expect(spec?.boxes.map((x) => x.kind)).toEqual(["code"]);
    }
  });

  it("classification lists at least one page", () => {
    expect(Classification.safeParse({ pages: [{ page: 1, formType: "W-2", copies: 2 }] }).success).toBe(true);
    expect(Classification.safeParse({ pages: [] }).success).toBe(false);
  });
});

describe("quote intake", () => {
  const base = {
    requestId: uuid, office: "universal",
    answers: { line: "auto", zip: "95076", cars: 2, age: "25", record: "clean", cov: "full", miles: "mid" },
    chosenCarrier: "Carrier A",
    contact: { name: "Sample Person", phone: "(831) 555-0100", best: "pm" },
    language: "es", source: "website", turnstileToken: "test-token",
  };

  it("accepts a website request and normalizes the phone", () => {
    const r = QuoteIntake.parse(base);
    expect(r.contact.phone).toBe("8315550100");
  });

  it("requires a Turnstile token for website requests but not phone ones", () => {
    const { turnstileToken: _omit, ...noToken } = base;
    void _omit;
    expect(QuoteIntake.safeParse(noToken).success).toBe(false);
    expect(QuoteIntake.safeParse({ ...noToken, source: "phone" }).success).toBe(true);
  });

  it("rejects answers outside the legacy calculator's options", () => {
    expect(QuoteAnswers.safeParse({ ...base.answers, cars: 7 }).success).toBe(false);
    expect(QuoteAnswers.safeParse({ ...base.answers, extra: 1 }).success).toBe(false);
    expect(QuoteAnswers.safeParse({ line: "home", zip: "95076", dwell: 410, hage: "mid", ded: "1000", claims: "0", brush: "no" }).success).toBe(false);
    expect(QuoteAnswers.safeParse({ line: "home", zip: "95076", dwell: 425, hage: "mid", ded: "1000", claims: "0", brush: "no" }).success).toBe(true);
  });

  it("never asks for a Social Security, license or card number", () => {
    const text = JSON.stringify(QuoteIntake.toJSONSchema?.() ?? {});
    expect(text).not.toMatch(/ssn|social|license|card/i);
  });

  it("rejects malformed phones and unknown fields", () => {
    expect(UsPhone.safeParse("555-0100").success).toBe(false);
    expect(UsPhone.parse("+1 831 555 0100")).toBe("8315550100");
    expect(QuoteIntake.safeParse({ ...base, ssn: "123" }).success).toBe(false);
  });
});

describe("desk and tax views", () => {
  it("parses a legacy desk-summary message", () => {
    const msg = { type: "desk-summary", desk: "service", items: [{ who: "Sample Co", what: "Cert: holder", when: "Due today", slack: 0, tone: "you_owe", view: "certs", focus: "c1" }] };
    expect(DeskSummaryMessage.safeParse(msg).success).toBe(true);
  });

  it("a tax document view holds only last-four TINs", () => {
    const view = {
      id: uuid, office: "universal", clientId: uuid, taxYear: 2026, formType: "W-2", status: "needs_check", source: "client_link",
      issuer: "Sample Employer", tinLast4: { employeeTin: "1234" }, flags: { box1: ["reads_disagree"] },
      checkedBy: null, checkedAt: null, handoff: null, createdAt: "2027-01-20T10:00:00Z",
    };
    expect(TaxDocumentView.safeParse(view).success).toBe(true);
    expect(TaxDocumentView.safeParse({ ...view, tinLast4: { employeeTin: "123-45-6789" } }).success).toBe(false);
  });

  it("upload start caps size and file types", () => {
    const ok = { token: "t".repeat(43), fileName: "w2.jpg", mimeType: "image/jpeg", bytes: 1_000_000, language: "en" };
    expect(UploadStart.safeParse(ok).success).toBe(true);
    expect(UploadStart.safeParse({ ...ok, bytes: 21 * 1024 * 1024 }).success).toBe(false);
    expect(UploadStart.safeParse({ ...ok, mimeType: "application/zip" }).success).toBe(false);
  });
});

describe("work list (facilitator principle)", async () => {
  const { WorkItem, TRANSIT_MAX_DAYS } = await import("../src/index.ts");
  const item = {
    id: uuid, type: "tax_season", status: "waiting_on_client", label: "Sample Client", language: "es", dueOn: null,
    assignee: null, nextStep: "W-2 from Sample Employer", refs: [{ system: "crosslink", kind: "return", externalId: "R-1" }],
    checklist: [{ id: uuid, expected: "W-2", from: "Sample Employer", status: "expected", updatedAt: "2027-01-05T10:00:00Z" }],
    amountDueCents: null, createdAt: "2027-01-02T10:00:00Z", closedAt: null,
  };
  it("accepts a work item that points at records elsewhere", () => {
    expect(WorkItem.safeParse(item).success).toBe(true);
  });
  it("has no place for copied record details, amounts on checklists or tax IDs", () => {
    expect(WorkItem.safeParse({ ...item, ssn: "900-00-0000" }).success).toBe(false);
    expect(WorkItem.safeParse({ ...item, policy: { premium: 1200 } }).success).toBe(false);
    expect(WorkItem.safeParse({ ...item, checklist: [{ ...item.checklist[0], amount: "52,340.18" }] }).success).toBe(false);
  });
  it("takes an optional short topic, never a long text", () => {
    expect(WorkItem.safeParse({ ...item, topic: "Workers comp" }).success).toBe(true);
    expect(WorkItem.safeParse({ ...item, topic: null }).success).toBe(true);
    expect(WorkItem.safeParse({ ...item, topic: "x".repeat(41) }).success).toBe(false);
    expect(WorkItem.safeParse({ ...item, topic: 7 }).success).toBe(false);
  });
  it("keeps transit short", () => {
    expect(Math.max(...Object.values(TRANSIT_MAX_DAYS))).toBeLessThanOrEqual(7);
  });
});

describe("connections and activity enums", async () => {
  const { ConnectionStatus, ConnectionSystem, ActorKind, UPLOAD_LINK_MAX_DAYS } = await import("../src/index.ts");
  it("match the schema's check constraints", () => {
    expect(ConnectionStatus.options).toEqual(["pending", "active", "expired", "revoked", "error"]);
    expect(ConnectionSystem.options).not.toContain("agency_desk");
    expect(ActorKind.options).toEqual(["staff", "system", "client"]);
    expect(UPLOAD_LINK_MAX_DAYS).toBeLessThanOrEqual(120);
  });
});

describe("work patch and create", async () => {
  const { WorkPatch, WorkCreate } = await import("../src/index.ts");
  it("allows only work-list fields", () => {
    expect(WorkPatch.safeParse({ status: "done" }).success).toBe(true);
    expect(WorkPatch.safeParse({ addRefs: [{ system: "email", kind: "payment_confirmation", externalId: "CONF-123" }] }).success).toBe(true);
    expect(WorkPatch.safeParse({}).success).toBe(false);
    expect(WorkPatch.safeParse({ label: "x" }).success).toBe(false);
    expect(WorkPatch.safeParse({ details: { premium: 1 } }).success).toBe(false);
  });
  it("creates without ids or copied details", () => {
    const ok = { type: "renewal", label: "Sample Co", language: "en", dueOn: "2027-02-01", nextStep: null, refs: [], checklist: [] };
    expect(WorkCreate.safeParse(ok).success).toBe(true);
    expect(WorkCreate.safeParse({ ...ok, id: "x" }).success).toBe(false);
  });
  it("creates with an optional topic of at most 40 characters", () => {
    const ok = { type: "quote_request", label: "Sample Co", language: "en", dueOn: null, nextStep: null, refs: [], checklist: [] };
    expect(WorkCreate.safeParse({ ...ok, topic: "Auto" }).success).toBe(true);
    expect(WorkCreate.safeParse({ ...ok, topic: null }).success).toBe(true);
    expect(WorkCreate.safeParse({ ...ok, topic: "x".repeat(41) }).success).toBe(false);
    expect(WorkPatch.safeParse({ topic: "Auto" }).success).toBe(false);
  });
});

describe("tax IDs hidden in other boxes", () => {
  it("treats the SSA-1099 claim number (SSN plus a letter) as a tax ID", () => {
    const box = FORM_SPECS["SSA-1099"].boxes.find((x) => x.key === "claimNumber");
    expect(box?.kind).toBe("tin");
  });
});
