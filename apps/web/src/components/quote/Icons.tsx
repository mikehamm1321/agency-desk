import type { QuoteLine } from "@agency/core/contracts";

// Line icons from the legacy demo (legacy/quote/index.html, `ICON`).
const PATHS: Record<QuoteLine, React.ReactNode> = {
  auto: (<><path d="M5 16h14M6 16l1.5-5h9L18 16M7 19v-3m10 3v-3" /><circle cx="8" cy="16" r="1" /><circle cx="16" cy="16" r="1" /></>),
  home: (<><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-6h4v6" /></>),
  renters: (<><rect x="5" y="3" width="14" height="18" rx="1" /><path d="M9 7h2m2 0h2M9 11h2m2 0h2M9 15h2m2 0h2" /></>),
  life: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  gl: (<><path d="M4 20V9l8-5 8 5v11" /><path d="M9 20v-6h6v6" /></>),
  wc: (<><circle cx="12" cy="7" r="3" /><path d="M6 21v-2a6 6 0 0 1 12 0v2" /><path d="M8 4l4-2 4 2" /></>),
  cauto: (<><path d="M3 16V7h11v9M14 10h4l3 3v3h-7" /><circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" /></>),
  event: (<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4m6-4v4" /></>),
};

const svg = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function LineIcon({ line }: { line: QuoteLine }) {
  return <svg {...svg} className="h-[22px] w-[22px]" aria-hidden="true">{PATHS[line]}</svg>;
}

export function ShieldMark() {
  return (
    <svg {...svg} className="h-5 w-5" aria-hidden="true">
      <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" /><path d="M9 12l2 2 4-4" />
    </svg>
  );
}
