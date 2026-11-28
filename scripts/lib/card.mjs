// Reads a task card (docs/tasks/AD-xxx.md): its owned paths and its verify commands.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./run.mjs";

export function cardPath(id) {
  return join(ROOT, "docs/tasks", `${id}.md`);
}

export function readCard(id) {
  const path = cardPath(id);
  if (!existsSync(path)) throw new Error(`no card ${id} at docs/tasks/${id}.md`);
  const text = readFileSync(path, "utf8");
  const section = (name) => {
    const m = text.match(new RegExp(`^## ${name}\\s*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, "m"));
    return m ? m[1] : "";
  };
  // Every backticked path on an Owns bullet counts (a bullet may list several, comma separated).
  const owns = section("Owns").split("\n").filter((l) => l.startsWith("- "))
    .flatMap((l) => [...l.matchAll(/`([^`]+)`/g)].map((m) => m[1]));
  const verifyBlock = section("Verify").match(/```(?:sh|bash)?\n([\s\S]*?)```/);
  const verify = verifyBlock ? verifyBlock[1].split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")) : [];
  const done = [...section("Done when").matchAll(/^- \[[ x]\] (.+)$/gm)].map((m) => m[1]);
  return { id, text, owns, verify, done };
}

// Glob match for owned paths: `**` any depth, `*` within one segment.
export function globToRegExp(glob) {
  const re = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*\/?/g, "\u00a7DEEP\u00a7")
    .replace(/\*/g, "[^/]*")
    .replace(/\u00a7DEEP\u00a7/g, ".*");
  return new RegExp(`^${re}$`);
}

export function isOwned(file, owns) {
  return owns.some((g) => globToRegExp(g).test(file));
}
