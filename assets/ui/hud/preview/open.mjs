// A headless page with the HUD over a real scene.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { repo, serve } from "../../../environments/first-room/preview/server.mjs";
export const here = dirname(fileURLToPath(import.meta.url));
export async function openHud() {
  const { chromium } = createRequire(import.meta.url)("playwright"), server = await serve(), browser = await chromium.launch(), problems = [], base = server.url + "/@fs" + repo + "/assets/ui/hud/";
  async function page(width, height, dpr = 1, options = {}) {
    const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, reducedMotion: options.still ? "reduce" : "no-preference" });
    p.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(m.text().slice(0, 300)); });
    p.on("pageerror", (e) => problems.push(e.message)); p.on("response", (r) => { if (r.status() >= 400) problems.push(r.status() + " " + r.url()); });
    await p.route("**/blank", (r) => r.fulfill({ contentType: "text/html", body: '<link rel="icon" href="data:,"><style>body{margin:0}#stage{position:relative;width:100vw;height:100vh;overflow:hidden}#stage img{width:100%;height:100%;object-fit:cover;image-rendering:pixelated;display:block}</style><div id="stage"><img alt=""></div>' }));
    await p.goto(server.url + "/blank");
    await p.evaluate(async (base) => { const [kit, st] = await Promise.all([import(base + "hud.js"), import(base + "preview/states.js")]); Object.assign(window, { kit, STATES: st.STATES, stage: document.querySelector("#stage") }); await new Promise((r) => { const i = new Image(); i.onload = r; i.src = kit.atlasUrl; }); window.hud = kit.createHud(stage); }, base);
    p.scene = async (name) => { const data = name && "data:image/webp;base64," + readFileSync(join(here, "scenes", name + ".webp")).toString("base64"); await p.evaluate(async (d) => { const i = stage.querySelector("img"); i.hidden = !d; if (d) { i.src = d; await i.decode(); } }, data); };
    p.state = (s) => p.evaluate((s) => hud.set(typeof s === "string" ? STATES[s] : s), s);
    return p;
  }
  return { page, problems, base, async close() { await browser.close(); await server.close(); } };
}
