// Headless Chromium on a blank page of the preview server. Collects every console error and failed request.
import { createRequire } from "node:module";
import { repo, serve } from "../../../environments/first-room/preview/server.mjs";
export { repo };
export const PAGE = "/@fs" + repo + "/assets/audio/first-sounds/preview/index.html";
export async function open() {
  const { chromium } = createRequire(import.meta.url)("playwright"), server = await serve(), browser = await chromium.launch(), page = await browser.newPage(), problems = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(m.text().slice(0, 400)); }); page.on("pageerror", (e) => problems.push(e.message));
  page.on("response", (r) => { if (r.status() >= 400) problems.push(r.status() + " " + r.url()); }); page.on("requestfailed", (r) => problems.push("failed " + r.url()));
  await page.route("**/blank", (r) => r.fulfill({ contentType: "text/html", body: '<link rel="icon" href="data:,"><body></body>' })); await page.goto(server.url + "/blank");
  await page.evaluate(async (path) => { window.lib = await import(path); }, "/@fs" + repo + "/assets/audio/first-sounds/preview/lib.js");
  return { browser, page, problems, url: server.url, async close() { await browser.close(); await server.close(); } };
}
