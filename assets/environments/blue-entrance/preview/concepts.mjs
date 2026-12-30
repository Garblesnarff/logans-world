// Pass 1 evidence: the same cameras on all three blockouts.   node concepts.mjs OUT_DIR
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { open } from "./browser.mjs";

const out = resolve(process.argv[2]), views = { low: { mode: "low" }, high: { mode: "high" }, distant: { mode: "free" } };
const b = await open("concepts.js");
const save = async (file, ...args) => writeFileSync(join(out, file + ".png"), Buffer.from((await b.page.evaluate((a) => shoot(...a), args)).split(",")[1], "base64"));
try {
  await b.page.evaluate(async () => { window.shoot = await lib.createConcepts(renderer); });
  for (const n of ["ribbon", "cliff", "roll"]) for (const v in views) for (const flat of [0, 1]) await save(`${n}-${v}-${flat}`, n, views[v], 0, !!flat);
  for (const [i, t] of [0, 3.4, 4.8, 7.2].entries()) await save("move-" + i, "roll", { mode: "low" }, t);
  if (b.problems.length) throw new Error(b.problems.join("\n"));
} finally { await b.close(); }
