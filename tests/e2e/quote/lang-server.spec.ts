import { expect, test } from "@playwright/test";

// <html lang> is right in the server's HTML, before any script runs (src/proxy.ts + app/layout.tsx).
test("the server HTML carries lang=es for Spanish visitors and lang=en otherwise", async ({ request }) => {
  const es = await request.get("/q/demo?lang=es");
  expect(await es.text()).toMatch(/<html[^>]*\slang="es"/);
  const accept = await request.get("/q/demo", { headers: { "accept-language": "es-MX,es;q=0.9" } });
  expect(await accept.text()).toMatch(/<html[^>]*\slang="es"/);
  const en = await request.get("/q/demo", { headers: { "accept-language": "en-US" } });
  expect(await en.text()).toMatch(/<html[^>]*\slang="en"/);
  const home = await request.get("/", { headers: { "accept-language": "es-MX" } });
  expect(await home.text()).toMatch(/<html[^>]*\slang="en"/);
});
