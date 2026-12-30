// The sound of a story as raw 16-bit stereo at 44100 Hz: node render.mjs tree OUT.raw
import { writeFileSync } from "node:fs";
import { open } from "./browser.mjs";
const [name, out] = process.argv.slice(2), b = await open(), r = await b.page.evaluate(async (n) => { const s = await lib.story(n); return { ...lib.pack(s), log: s.log }; }, name);
writeFileSync(out, Buffer.from(r.data, "base64")); console.log(name, "peak", r.top.toFixed(2), r.log.map(([t, n]) => t + " " + n).join(", ")); if (b.problems.length) { console.log(b.problems); process.exitCode = 1; } await b.close();
