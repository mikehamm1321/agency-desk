// AD-024: @agency/db (the database pool and the staff session) is server only. This fails if any client component
// ("use client") in apps/web/src, or anything it imports, or any file under apps/web/public, reaches @agency/db or the
// server helpers in apps/web/src/lib/server.
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./pg.ts";

const IMPORT = /(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\sfrom\s*)?["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|require\s*\(\s*["']([^"']+)["']\s*\)/g;
const EXT = ["", ".ts", ".tsx", ".mts", ".js", ".jsx", ".mjs", "/index.ts", "/index.tsx", "/index.mjs", "/index.js"];
const CODE = /\.(?:[cm]?[jt]sx?)$/;

const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map(String)
  .map((f) => join(dir, f)).filter((f) => statSync(f).isFile()) : []);

const isClient = (src: string) => /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use client["']/.test(src);

/** Every path from a client file to forbidden code, as "a -> b -> @agency/db". */
export function clientLeaks(webRoot: string): string[] {
  const src = join(webRoot, "src");
  const forbiddenDirs = [join(src, "lib/server"), resolve(webRoot, "../../packages/db")];
  const forbidden = (spec: string, file: string | null) =>
    spec === "@agency/db" || spec.startsWith("@agency/db/") || (file !== null && forbiddenDirs.some((d) => file === d || file.startsWith(d + "/")));
  const resolveSpec = (from: string, spec: string): string | null => {
    const base = spec.startsWith("@/") ? join(src, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
    if (!base) return null;
    for (const e of EXT) if (existsSync(base + e) && statSync(base + e).isFile()) return base + e;
    return base;
  };
  const leaks: string[] = [];
  const visit = (file: string, chain: string[], seen: Set<string>) => {
    if (seen.has(file) || !CODE.test(file) || !existsSync(file)) return;
    seen.add(file);
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(IMPORT)) {
      const spec = m[1] ?? m[2] ?? m[3]!;
      const target = resolveSpec(file, spec);
      const here = [...chain, relative(webRoot, file)];
      if (forbidden(spec, target)) leaks.push([...here, target ? relative(webRoot, target) : spec].join(" -> "));
      else if (target) visit(target, here, seen);
    }
  };
  for (const f of walk(src)) if (CODE.test(f) && isClient(readFileSync(f, "utf8"))) visit(f, [], new Set());
  for (const f of walk(join(webRoot, "public"))) {
    const text = readFileSync(f, "utf8");
    if (/@agency\/db|packages\/db\/|lib\/server\//.test(text)) leaks.push(relative(webRoot, f) + " -> @agency/db");
  }
  return leaks;
}

describe("@agency/db is server only", () => {
  it("no client component, nothing it imports, and nothing in public/ reaches @agency/db or lib/server", () => {
    expect(clientLeaks(join(ROOT, "apps/web"))).toEqual([]);
  });

  it("the check catches direct, aliased, relative and transitive imports", () => {
    const web = join(mkdtempSync(join(tmpdir(), "agency-db-leak-")), "apps/web");
    const put = (p: string, s: string) => { mkdirSync(dirname(join(web, p)), { recursive: true }); writeFileSync(join(web, p), s); };
    put("src/lib/server/desk.ts", `import { db } from "@agency/db";\nexport const x = db;\n`);
    put("src/lib/helper.ts", `export { x } from "./server/desk";\n`);
    put("src/lib/safe.ts", `export const y = 1;\n`);
    put("src/app/a.tsx", `"use client";\nimport { db } from "@agency/db";\n`);
    put("src/app/b.tsx", `// a comment\n'use client'\nimport { x } from "@/lib/server/desk";\n`);
    put("src/app/c.tsx", `"use client";\nimport { x } from "../lib/helper";\nimport { y } from "@/lib/safe";\n`);
    put("src/app/d.tsx", `"use client";\nconst m = await import("@agency/db/src/client.ts");\n`);
    put("src/app/server-page.tsx", `import { db } from "@agency/db";\n`);
    put("public/desk/page.js", `import "../../../packages/db/src/index.ts";\n`);
    const leaks = clientLeaks(web);
    expect(leaks.some((l) => l.startsWith("src/app/a.tsx -> @agency/db"))).toBe(true);
    expect(leaks.some((l) => l.startsWith("src/app/b.tsx -> src/lib/server/desk.ts"))).toBe(true);
    expect(leaks.some((l) => l.startsWith("src/app/c.tsx -> src/lib/helper.ts -> src/lib/server/desk.ts"))).toBe(true);
    expect(leaks.some((l) => l.startsWith("src/app/d.tsx -> @agency/db/src/client.ts"))).toBe(true);
    expect(leaks.some((l) => l.startsWith("public/desk/page.js"))).toBe(true);
    expect(leaks.some((l) => l.includes("server-page"))).toBe(false);
    expect(leaks.some((l) => l.includes("safe"))).toBe(false);
  });

  it("the package itself refuses to load in a browser", () => {
    expect(readFileSync(join(ROOT, "packages/db/src/client.ts"), "utf8")).toContain(`typeof window !== "undefined"`);
  });
});
