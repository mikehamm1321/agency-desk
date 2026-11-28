// AD-042: on a production server without AGENCY_DEMO (a real deployment before staff sign-in exists) the sample
// sign-in never works: every desk page shows "Sign-in is not set up yet" and every route answers 503, setting nothing.
import { bareTest as test, expect } from "./servers.ts";

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "one server check is enough"));

const W2 = "00000000-0000-4000-8000-000000000201";

test("pages show the plain notice and no sample data, whatever the cookies say", async ({ page, context, baseURL }) => {
  const host = new URL(baseURL!).hostname;
  await context.addCookies([["desk_role", "owner"], ["desk_mock", "abcdefgh12345"]].map(([name, value]) => ({ name: name!, value: value!, domain: host, path: "/desk/tax" })));
  for (const path of ["/desk/tax", `/desk/tax/doc/${W2}`, "/desk/tax/doc/00000000-0000-4000-8000-000000000999"]) {
    const res = await page.goto(path);
    const html = await res!.text();
    await expect(page.getByTestId("not-configured"), path).toContainText("Sign-in is not set up yet");
    for (const leak of ["Hernández", "Harborlight", "6324", "role-select", "/desk/tax/api/image/"]) expect(html.includes(leak), `${path} ${leak}`).toBe(false);
  }
});

test("every route answers 503 not_configured and sets no cookie", async ({ request, baseURL }) => {
  const origin = { origin: baseURL!.replace(/\/$/, ""), cookie: "desk_role=owner; desk_mock=abcdefgh12345" };
  const gets = [`/desk/tax/api/doc/${W2}`, `/desk/tax/api/doc/${W2}/sheet?format=pdf`, `/desk/tax/api/image/${"a".repeat(48)}`];
  for (const path of gets) {
    const res = await request.get(path, { headers: origin });
    expect(res.status(), path).toBe(503);
    expect(await res.json(), path).toEqual({ error: "not_configured" });
    expect(res.headers()["set-cookie"], path).toBeUndefined();
  }
  const posts: [string, unknown][] = [["reveal", { path: "employeeTin" }], ["corrections", { changes: [{ path: "box2", confirm: true }] }], ["checked", {}], ["form-type", { formType: "ID" }], ["handoff", { route: "sheet" }]];
  for (const [path, data] of posts) {
    const res = await request.post(`/desk/tax/api/doc/${W2}/${path}`, { data, headers: origin });
    expect(res.status(), path).toBe(503);
    expect(await res.json(), path).toEqual({ error: "not_configured" });
    expect(res.headers()["set-cookie"], path).toBeUndefined();
  }
  const session = await request.post("/desk/tax/api/session", { form: { role: "owner", lang: "es", next: "/desk/tax" }, headers: { origin: origin.origin }, maxRedirects: 0 });
  expect(session.status()).toBe(503);
  expect(await session.json()).toEqual({ error: "not_configured" });
  expect(session.headers()["set-cookie"]).toBeUndefined();
});
