// AD-042: runs the desk's data-layer tests (store.node.ts) in plain Node and fails with their output when one fails.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "no browser needed: run once"));

test("tax desk store, guard, checks, hand-off and sheet (node --test store.node.ts)", () => {
  test.setTimeout(120_000);
  const file = join(__dirname, "store.node.ts");
  const run = spawnSync(process.execPath, ["--test", "--test-reporter=dot", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--disable-warning=ExperimentalWarning", file], {
    encoding: "utf8", env: { ...process.env, ANTHROPIC_API_KEY: "", RECORD: "" }, timeout: 110_000,
  });
  expect(run.status, `${run.stdout}\n${run.stderr}`.slice(-6000)).toBe(0);
});
