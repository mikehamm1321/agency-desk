// What a work-list change may look like (AD-022), built from the contract in packages/core/src/contracts/work.ts.
import { ChecklistItem, WorkItem } from "../../../packages/core/src/contracts/work.ts";

/** status, due date, assignee, next step, and a checklist item's status: nothing else. */
export const WorkPatch = WorkItem.pick({ status: true, dueOn: true, assignee: true, nextStep: true }).partial()
  .extend({ checklist: ChecklistItem.pick({ id: true, status: true }).strict().array().min(1).optional() })
  .strict()
  .refine((p) => Object.keys(p).length > 0, "empty patch");
