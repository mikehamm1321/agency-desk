// The plain "agency website" page the embed tests load, and height readers for its calculator frame.
import type { Page } from "@playwright/test";

export const hostPage = (scriptSrc: string, attrs: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Agency site</title></head>
<body style="margin:0;font-family:sans-serif">
  <h1>Our agency</h1>
  <p>Get a ballpark price below.</p>
  <script src="${scriptSrc}" ${attrs}></script>
  <p id="after">Call us any time.</p>
</body></html>`;

export const frameHeights = (page: Page) =>
  page.evaluate(() => {
    const f = document.querySelector<HTMLIFrameElement>("iframe[data-agency-desk-quote]");
    return f ? Math.round(f.getBoundingClientRect().height) : -1;
  });

export const contentHeight = async (page: Page) => {
  const frame = page.frame({ url: /\/q\/demo\?embed=1/ });
  if (!frame) return -2;
  return frame.evaluate(() => Math.ceil(document.querySelector("[data-embed]")!.getBoundingClientRect().height));
};
