"use client";
// Inside the Office Desk home's frame, the tax desk tells the home what is open (AD-034), like the other desks do:
// status-only lines (lib/tax-desk/summary.ts), posted to the parent page on the same origin only. Opened on its own,
// it posts nothing. Renders nothing.
import { useEffect } from "react";
import type { SummaryItem } from "@/lib/tax-desk/summary";

export function DeskSummary({ items }: { items: SummaryItem[] }) {
  useEffect(() => {
    if (window.parent === window) return;
    try {
      window.parent.postMessage({ type: "desk-summary", desk: "tax", items }, window.location.origin);
    } catch {
      // A parent on another origin gets nothing.
    }
  }, [items]);
  return null;
}
