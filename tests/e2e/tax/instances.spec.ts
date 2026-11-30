// AD-035: the tax desk demo across two real `next start` servers (two instances that share nothing). A preparer's
// confirm goes to one, the tick to the other, and the front desk's list on the first shows it checked: the state is
// this browser's signed changes cookie, replayed on the sample season by whichever server answers.
import { expect, test } from "@playwright/test";
import { startServer } from "./servers.ts";

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "no browser needed: run once"));

const W2 = "00000000-0000-4000-8000-000000000201";

test("a check made across two servers shows on both", async () => {
  test.setTimeout(90_000);
  const [one, two] = await Promise.all([startServer(true), startServer(true)]);
  try {
    let changes = "";
    const jar = (role: string) => `desk_role=${role}${changes ? `; desk_changes=${changes}` : ""}`;
    const post = async (base: string, path: string, body: unknown) => {
      const res = await fetch(`${base}/desk/tax/api/doc/${W2}/${path}`, {
        method: "POST", headers: { "content-type": "application/json", origin: base, cookie: jar("preparer") }, body: JSON.stringify(body),
      });
      const next = res.headers.get("set-cookie")?.match(/desk_changes=([^;]+)/)?.[1];
      if (next) changes = next;
      return res;
    };
    expect((await post(one.url, "corrections", { changes: [{ path: "box2", confirm: true }] })).status).toBe(200);
    // Without the confirm the tick is refused: the second server must have replayed it.
    const tick = await post(two.url, "checked", {});
    expect(tick.status).toBe(200);
    expect((await tick.json()).view.status).toBe("checked");

    for (const base of [one.url, two.url]) {
      const doc = await (await fetch(`${base}/desk/tax/api/doc/${W2}`, { headers: { cookie: jar("preparer") } })).json();
      expect(doc.view.status).toBe("checked");
      const list = await (await fetch(`${base}/desk/tax?show=all`, { headers: { cookie: jar("front_desk") } })).text();
      expect(list).toMatch(new RegExp(`data-id="${W2}" data-status="checked"`));
    }
    // A browser without the cookie still sees the untouched sample season.
    const fresh = await (await fetch(`${two.url}/desk/tax/api/doc/${W2}`, { headers: { cookie: "desk_role=preparer" } })).json();
    expect(fresh.view.status).toBe("needs_check");
  } finally {
    one.stop();
    two.stop();
  }
});
