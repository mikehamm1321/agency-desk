import { expect, test, type Page } from "@playwright/test";
import { FORBIDDEN_CLAIM, LINES, answersFor, dollars, expectEstimateOnPage, expectRangeText, expected, formFieldDescriptions } from "./helpers.ts";

const LINE_NAMES_EN = { auto: "Auto", home: "Home", renters: "Renters", life: "Life", gl: "General liability", wc: "Workers' comp", cauto: "Commercial auto", event: "Special event" };
const LINE_NAMES_ES = { auto: "Auto", home: "Casa", renters: "Inquilinos", life: "Vida a término", gl: "Responsabilidad civil general", wc: "Compensación laboral", cauto: "Auto comercial", event: "Evento especial" };

// The shared test server has no intake set up, so a send there fails (and the page now says so). These tests are
// about the calculator; the real intake, end to end, is in tests/e2e/intake/page.spec.ts. Here the intake answers
// as the server does when it took the request, and records what was posted.
const intakePosts = new WeakMap<Page, Record<string, unknown>[]>();
test.beforeEach(async ({ page }) => {
  const posts: Record<string, unknown>[] = [];
  intakePosts.set(page, posts);
  await page.route("**/api/intake/quote", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as Record<string, unknown>;
    posts.push(body);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ received: true, requestId: body.requestId }) });
  });
});

/** Counts estimate requests the page makes. */
function countEstimateCalls(page: Page) {
  const calls = { n: 0 };
  page.on("request", (r) => { if (r.url().endsWith("/api/quote/estimate")) calls.n += 1; });
  return calls;
}

test.describe("each line reaches an estimate equal to estimateQuote", () => {
  for (const line of LINES) {
    test(`${line} (EN)`, async ({ page }) => {
      const calls = countEstimateCalls(page);
      await page.goto("/q/demo");
      await page.locator(`[data-line="${line}"]`).click();
      await expect(page.getByRole("heading", { level: 2, name: LINE_NAMES_EN[line] })).toBeVisible();
      await page.locator('[data-action="see-estimate"]').click();
      await expectEstimateOnPage(page, answersFor(line));
      expect(calls.n).toBe(1);
    });
    test(`${line} (ES)`, async ({ page }) => {
      await page.goto("/q/demo?lang=es");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Un precio aproximado en un minuto.");
      await page.locator(`[data-line="${line}"]`).click();
      await expect(page.getByRole("heading", { level: 2, name: LINE_NAMES_ES[line] })).toBeVisible();
      await page.getByRole("button", { name: "Ver mi precio aproximado" }).click();
      await expectEstimateOnPage(page, answersFor(line));
      await expect(page.getByText("Qué mueve este precio")).toBeVisible();
      await expect(page.getByTestId("range").getByText("Un agente le confirmará el precio final.")).toBeVisible();
    });
  }
});

test("changed answers give the server's estimate for those answers", async ({ page }) => {
  await page.goto("/q/demo?type=auto");
  await page.locator("#q-cars").fill("3");
  await page.getByText("DUI or suspension (SR-22)").click();
  await page.getByText("16 to 20").click();
  await page.getByText("Over 15,000").click();
  await page.locator('[data-action="see-estimate"]').click();
  await expectEstimateOnPage(page, answersFor("auto", { cars: "3", record: "dui", age: "16", miles: "high" }));

  await page.getByRole("button", { name: "Change answers" }).click();
  await page.locator("#q-zip").fill("93901");
  await page.getByText("State minimum").click();
  await page.locator('[data-action="see-estimate"]').click();
  await expectEstimateOnPage(page, answersFor("auto", { cars: "3", record: "dui", age: "16", miles: "high", cov: "min", zip: "93901" }));
});

test("home with a larger rebuild cost, and an event over three days", async ({ page }) => {
  await page.goto("/q/demo?type=home");
  await page.locator("#q-dwell").fill("725");
  await page.getByText("Yes", { exact: true }).click();
  await page.locator('[data-action="see-estimate"]').click();
  await expectEstimateOnPage(page, answersFor("home", { dwell: "725", brush: "yes" }));

  await page.goto("/q/demo?type=event");
  await page.locator("#q-days").fill("3");
  await page.getByText("Yes", { exact: true }).click();
  await page.locator('[data-action="see-estimate"]').click();
  await expectEstimateOnPage(page, answersFor("event", { days: "3", alc: "yes" }));
  await expect(page.getByTestId("range")).toContainText("for 3 days");
});

test("the page shows only what the server returns", async ({ page }) => {
  const fake = { ...expected(answersFor("renters")) };
  fake.carriers = fake.carriers.map((c, i) => ({ ...c, cents: 123400 + i * 500 }));
  fake.range = { lowCents: 123400, highCents: 124400 };
  await page.route("**/api/quote/estimate", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ estimate: fake }) }));
  await page.goto("/q/demo?type=renters");
  await page.locator('[data-action="see-estimate"]').click();
  await expectRangeText(page.getByTestId("range"), 123400, 124400);
  await expect(page.locator('[data-carrier="Carrier B"]')).toContainText(dollars(123900));
});

test("bad answers are caught before sending; a refused request shows a plain message", async ({ page }) => {
  const calls = countEstimateCalls(page);
  await page.goto("/q/demo?type=auto");
  await page.locator("#q-cars").fill("9");
  await page.locator("#q-zip").fill("950");
  await page.locator('[data-action="see-estimate"]').click();
  await expect(page.getByTestId("form-error")).toHaveText("Check the answers marked above.");
  await expect(page.locator("#q-cars")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#q-zip")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Enter a whole number from 1 to 6.")).toBeVisible();
  // Focus goes to the first field to fix; the ZIP keeps its hint next to its error; errors are not colour only.
  await expect(page.locator("#q-zip")).toBeFocused();
  await expect(page.locator("#q-zip")).toHaveAttribute("aria-describedby", "q-zip-hint q-zip-err");
  await expect(page.locator("#q-zip")).toHaveAccessibleDescription(/Used to show where you are.*Error: Enter a 5-digit ZIP code\./);
  await expect(page.locator("#q-cars")).toHaveAccessibleDescription("Error: Enter a whole number from 1 to 6.");
  expect(calls.n).toBe(0);

  await page.route("**/api/quote/estimate", (route) => route.fulfill({ status: 400, contentType: "application/json", body: '{"error":"invalid_answers"}' }));
  await page.locator("#q-cars").fill("2");
  await page.locator("#q-zip").fill("95076");
  await page.locator('[data-action="see-estimate"]').click();
  await expect(page.getByTestId("form-error")).toHaveText("Check the answers marked above.");
  await expect(page.getByTestId("range")).toHaveCount(0);
});

test("contact step builds one request and the sent screen shows it (demo says nothing was sent)", async ({ page }) => {
  await page.goto("/q/demo?type=wc");
  await page.locator('[data-action="see-estimate"]').click();
  const want = expected(answersFor("wc"));
  const pickCarrier = want.carriers[2]!;
  // One choice among the carriers: a radio group, read as "1 of 3", with a line on what choosing does.
  const group = page.getByRole("radiogroup", { name: "Three sample carriers" });
  await expect(group).toHaveAccessibleDescription("Choose the carrier you want the agent to start with.");
  await expect(group.getByRole("radio")).toHaveCount(want.carriers.length);
  await page.locator(`[data-carrier="${pickCarrier.carrier}"]`).click();
  await expect(page.locator(`[data-carrier="${pickCarrier.carrier}"] input`)).toBeChecked();
  await expect(group.getByRole("radio", { checked: true })).toHaveCount(1);
  await page.locator('[data-action="request"]').click();

  // The Turnstile widget sits in the contact form itself, never in a panel added to the page at Send.
  await expect(page.locator('[data-screen="contact"] form [data-turnstile]')).toHaveCount(1);
  await page.locator('[data-action="send"]').click();
  await expect(page.getByText("Enter your name.")).toBeVisible();
  await expect(page.getByText("Enter a 10-digit phone number.")).toBeVisible();
  await expect(page.locator("#c-name")).toBeFocused();
  await expect(page.locator("#c-phone")).toHaveAccessibleDescription("Error: Enter a 10-digit phone number.");
  expect(await page.locator("body > [data-turnstile]").count()).toBe(0);

  await page.locator("#c-name").fill("Alex Sample");
  await page.locator("#c-phone").fill("555 010 0100");
  await page.getByText("Text me").click();
  // A double tap: two clicks in one go, before the page can re-render.
  await page.locator('[data-action="send"]').evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
  const done = page.locator('[data-screen="done"]');
  await expect(done).toBeVisible();
  await expect(done.getByRole("heading", { level: 2 })).toHaveText("Request sent to Sample Agency");
  await expect(done).toContainText("Nothing was actually sent in this demo.");
  await expect(done).toContainText(`${dollars(pickCarrier.cents)} a month`);
  await expect(done).toContainText(pickCarrier.carrier);
  await expect(done).toContainText("(555) 010-0100");
  await expect(done).toContainText("Text me");
  const id = await done.getAttribute("data-request-id");
  expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  // One request for the double tap, with the widget's token, the chosen carrier and no price.
  const posts = intakePosts.get(page)!;
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ requestId: id, chosenCarrier: pickCarrier.carrier, source: "website", contact: { name: "Alex Sample", phone: "5550100100", best: "text" } });
  expect(typeof posts[0]!.turnstileToken).toBe("string");
  expect(posts[0]!.turnstileToken).not.toBe("turnstile-pending");
  expect(JSON.stringify(posts[0])).not.toMatch(/cents/i);

  // Back to the same estimate would reuse the id; a new estimate gets a new one.
  await page.getByRole("button", { name: "Start another estimate" }).click();
  await page.locator('[data-line="wc"]').click();
  await page.locator('[data-action="see-estimate"]').click();
  await page.locator('[data-action="request"]').click();
  await page.locator("#c-name").fill("Alex Sample");
  await page.locator("#c-phone").fill("5550100100");
  await page.locator('[data-action="send"]').click();
  await expect(page.locator('[data-screen="done"]')).not.toHaveAttribute("data-request-id", id!);
});

test("EN/ES toggle switches the copy mid-flow and keeps the estimate", async ({ page }) => {
  await page.goto("/q/demo?type=gl");
  await page.locator('[data-action="see-estimate"]').click();
  await expectEstimateOnPage(page, answersFor("gl"));
  await expect(page.getByRole("button", { name: "Español", exact: true })).toHaveAttribute("lang", "es");
  await page.getByRole("button", { name: "Español", exact: true }).click();
  await expect(page.getByText("Tres aseguradoras de muestra").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar a un agente" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expectEstimateOnPage(page, answersFor("gl"));
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByRole("button", { name: "Send to an agent" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

for (const lang of ["en", "es"] as const) {
  test(`no SSN, license or card fields; rough-price wording only; no em dashes (${lang})`, async ({ page }) => {
    const fields: string[] = [];
    const texts: string[] = [];
    const snap = async () => {
      fields.push(...(await formFieldDescriptions(page)));
      const disclaimer = (await page.getByTestId("disclaimer").count()) ? await page.getByTestId("disclaimer").innerText() : "";
      texts.push((await page.locator("body").innerText()).replace(disclaimer, ""));
    };
    await page.goto(`/q/demo?lang=${lang}`);
    await snap();
    for (const line of LINES) {
      await page.locator(`[data-line="${line}"]`).click();
      await snap();
      await page.locator('[data-action="see-estimate"]').click();
      await expect(page.getByTestId("range")).toBeVisible();
      await snap();
      await page.locator('[data-action="request"]').click();
      await snap();
      await page.locator("#c-name").fill("Alex Sample");
      await page.locator("#c-phone").fill("5550100100");
      await page.locator('[data-action="send"]').click();
      await expect(page.locator('[data-screen="done"]')).toBeVisible();
      await snap();
      await page.locator('[data-screen="done"] button').last().click();
    }
    expect(fields.length).toBeGreaterThan(20);
    for (const f of fields) expect(f, f).not.toMatch(/ssn|social|security|seguro social|licen|card|tarjeta|cc-|cvc|cvv|expir|dob|birth/i);
    for (const text of texts) {
      expect(text).not.toMatch(FORBIDDEN_CLAIM);
      expect(text).not.toContain("—");
    }
    // Nothing reads as a firm price or a promised callback.
    const all = texts.join(" ");
    expect(all).toContain(lang === "es" ? "Un agente le confirmará el precio final." : "An agent will confirm the final price.");
    expect(all).not.toMatch(/real price|precio real|calls you back|le llama/i);
  });
}

test("?type= preselects a line and unknown types start at the type step", async ({ page }) => {
  await page.goto("/q/demo?type=life");
  await expect(page.getByRole("heading", { level: 2, name: "Life" })).toBeVisible();
  await expect(page.locator("#q-lage")).toHaveValue("35");
  await page.goto("/q/demo?type=boat");
  await expect(page.getByRole("heading", { level: 2, name: "What would you like to insure?" })).toBeVisible();
});

test("unknown offices get a plain not-found page", async ({ page }) => {
  const res = await page.goto("/q/no-such-office");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Calculator not found" })).toBeVisible();
  await expect(page.getByText("Calculadora no encontrada")).toBeVisible();
  await expect(page.locator("[data-line]")).toHaveCount(0);
});

test("touch targets are at least 44px and nothing scrolls sideways at 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  const check = async () => {
    const small = await page.locator("button:visible, select:visible, input:not([type=radio]):visible, label:has(input[type=radio]):visible").evaluateAll((els) =>
      els.map((e) => ({ e: (e.textContent || (e as HTMLInputElement).name || e.tagName).trim().slice(0, 30), h: e.getBoundingClientRect().height }))
        .filter((x) => x.h < 44));
    expect(small).toEqual([]);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(wide).toBeLessThanOrEqual(0);
  };
  await page.goto("/q/demo");
  await check();
  for (const line of ["auto", "gl", "event"] as const) {
    await page.locator(`[data-line="${line}"]`).click();
    await check();
    await page.locator('[data-action="see-estimate"]').click();
    await expect(page.getByTestId("range")).toBeVisible();
    await check();
    await page.locator('[data-action="request"]').click();
    await check();
    await page.locator("#c-name").fill("Alex Sample");
    await page.locator("#c-phone").fill("5550100100");
    await page.locator('[data-action="send"]').click();
    // The send is a real request now: measure the done screen once it has replaced the contact step, not the
    // contact step's nodes while React swaps them out (detached nodes measure 0).
    await expect(page.locator('[data-screen="done"]')).toBeVisible();
    await check();
    await page.locator('[data-screen="done"] button').last().click();
  }
});

test("the disclaimer says a request gives no coverage and the final price can differ (EN and ES)", async ({ page }) => {
  for (const [lang, words] of [
    ["en", ["Sending this request does not give you coverage.", "You have coverage only when the agency tells you your policy is in effect.", "Final prices can differ."]],
    ["es", ["Enviar esta solicitud no le da cobertura.", "Tiene cobertura solo cuando la agencia le confirme que su póliza está vigente.", "El precio final puede cambiar."]],
  ] as const) {
    await page.goto(`/q/demo?type=renters&lang=${lang}`);
    await page.locator('[data-action="see-estimate"]').click();
    await expect(page.getByTestId("disclaimer")).toContainText(words[0]);
    await expect(page.getByTestId("disclaimer")).toContainText(words[1]);
    await page.locator('[data-action="request"]').click();
    await page.locator("#c-name").fill("Alex Sample");
    await page.locator("#c-phone").fill("5550100100");
    await page.locator('[data-action="send"]').click();
    await expect(page.locator('[data-screen="done"]')).toContainText(words[2]);
  }
});

test("a send that fails says so with a retry and the agency's name and phone, never 'sent'; the retry then works", async ({ page }) => {
  let fail = true;
  let posts = 0;
  await page.route("**/api/intake/quote", async (route) => {
    posts += 1;
    if (fail) return route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"server_error"}' });
    return route.fallback();
  });
  await page.goto("/q/demo?type=renters");
  await page.locator('[data-action="see-estimate"]').click();
  await page.locator('[data-action="request"]').click();
  await page.locator("#c-name").fill("Alex Sample");
  await page.locator("#c-phone").fill("5550100100");
  await page.locator('[data-action="send"]').click();
  await expect(page.getByTestId("send-error")).toHaveText(
    "Your request was not sent. Check your connection and try again. If it keeps happening, call Sample Agency at (555) 010-0100.");
  await expect(page.getByTestId("send-error").getByRole("link", { name: "(555) 010-0100" })).toHaveAttribute("href", "tel:+15550100100");
  await expect(page.getByTestId("send-error")).toHaveAttribute("role", "alert");
  await expect(page.locator('[data-screen="done"]')).toHaveCount(0);
  await expect(page.locator('[data-screen="contact"]')).toBeVisible();
  await expect(page.locator('[data-action="send"]')).toHaveText("Try again");
  expect(posts).toBe(1);

  fail = false;
  await page.locator('[data-action="send"]').click();
  await expect(page.locator('[data-screen="done"]')).toBeVisible();
  expect(posts).toBe(2);
});

test("a network failure on send in Spanish shows the Spanish message, with the agency's phone", async ({ page }) => {
  await page.route("**/api/intake/quote", (route) => route.abort("internetdisconnected"));
  await page.goto("/q/demo?type=renters&lang=es");
  await page.locator('[data-action="see-estimate"]').click();
  await page.locator('[data-action="request"]').click();
  await page.locator("#c-name").fill("Alex Sample");
  await page.locator("#c-phone").fill("5550100100");
  await page.locator('[data-action="send"]').click();
  await expect(page.getByTestId("send-error")).toHaveText(
    "Su solicitud no se envió. Revise su conexión e intente de nuevo. Si sigue pasando, llame a Sample Agency al (555) 010-0100.");
  await expect(page.getByTestId("send-error").getByRole("link", { name: "(555) 010-0100" })).toHaveAttribute("href", "tel:+15550100100");
  await expect(page.locator('[data-action="send"]')).toHaveText("Intentar de nuevo");
  await expect(page.locator('[data-screen="done"]')).toHaveCount(0);
});

test("finished steps say 'Done' to a screen reader, and the range is read with 'to', not a dash", async ({ page }) => {
  await page.goto("/q/demo?type=auto");
  await page.locator('[data-action="see-estimate"]').click();
  const steps = page.getByRole("list", { name: "Steps" });
  await expect(steps.getByRole("listitem").nth(0)).toHaveText(/Done:\s*Type/);
  await expect(steps.getByRole("listitem").nth(2)).toHaveAttribute("aria-current", "step");
  const want = expected(answersFor("auto"));
  await expectRangeText(page.getByTestId("range"), want.range.lowCents, want.range.highCents);
});
