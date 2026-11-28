import { z } from "zod";

// The legacy desks talk to the home brief with postMessage({ type: "desk-summary", desk, items }).
// These shapes are taken from legacy/desk/split/*.html so the new desks (quotes, tax) report the same way.

export const DeskName = z.enum(["renewals", "service", "bills", "quotes", "tax"]);
export type DeskName = z.infer<typeof DeskName>;

export const DeskSummaryItem = z.object({
  who: z.string(),
  what: z.string(),
  when: z.string(),
  /** Days of slack: negative is late, 0 is due today. The brief sorts every desk's items by this, most overdue first. */
  slack: z.number().finite(),
  /** Free-form tone used for color (legacy values: block, warn, info, ok, done, follow_up, reply, waiting, you_owe). */
  tone: z.string(),
  view: z.string().optional(),
  open: z.string().optional(),
  focus: z.string().optional(),
  select: z.string().optional(),
});
export type DeskSummaryItem = z.infer<typeof DeskSummaryItem>;

export const DeskSummaryMessage = z.object({
  type: z.literal("desk-summary"),
  desk: DeskName,
  items: z.array(DeskSummaryItem),
});

/** One desk record saved through the store client (AD-022): records are saved one by one, never a whole-state blob. */
export const DeskRecord = z.object({
  desk: DeskName,
  kind: z.string().regex(/^[a-z_]+$/),
  id: z.string().min(1).max(100),
  version: z.number().int().min(0),
  data: z.record(z.string(), z.unknown()),
});
export type DeskRecord = z.infer<typeof DeskRecord>;
