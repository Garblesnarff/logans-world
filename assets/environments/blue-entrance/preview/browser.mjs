// Headless Chromium on a blank page of the preview server. Collects every console error and failed request.
import { createRequire } from "node:module";
import { page as index, repo, serve } from "./server.mjs";

export async function open(module = "stage.js") {
  const { chromium } = createRequire(import.meta.url)("playwright");
  const server = await serve();
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--enable-precise-memory-info"] });
  const page = await browser.newPage();
  const problems = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !m.text().includes("ReadPixels")) problems.push(m.text().slice(0, 400)); });
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("response", (r) => { if (r.status() >= 400) problems.push(r.status() + " " + r.url()); });
  page.on("requestfailed", (r) => problems.push("failed " + r.url()));
  await page.route("**/blank", (r) => r.fulfill({ contentType: "text/html", body: '<link rel="icon" href="data:,"><body></body>' }));
  await page.goto(server.url + "/blank");
  await page.evaluate(async (path) => {
    const m = await import(path);
    window.lib = m;
    window.renderer = new m.T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    renderer.setSize(640, 360, false);
    document.body.append(renderer.domElement);
    window.shot = (view, size = [640, 360], type = "image/png") => {
      renderer.setSize(...size, false);
      stage.draw(view);
      return renderer.domElement.toDataURL(type);
    };
  }, "/@fs" + repo + "/assets/environments/blue-entrance/preview/" + module);
  return { page, problems, url: server.url, index: server.url + index, async close() { await browser.close(); await server.close(); } };
}
