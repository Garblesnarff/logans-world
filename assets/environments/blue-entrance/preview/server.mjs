// Serves the preview through the game's own Vite and Three. No package or config changes.
//   node assets/environments/blue-entrance/preview/server.mjs      then open the printed address
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const repo = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../..");
export const page = "/@fs" + join(repo, "assets/environments/blue-entrance/preview/index.html");

export async function serve(port = 0) {
  const { createServer } = await import(pathToFileURL(join(repo, "apps/web/node_modules/vite/dist/node/index.js")).href);
  const cacheDir = mkdtempSync(join(tmpdir(), "blue-entrance-"));
  const server = await createServer({
    root: join(repo, "apps/web"), configFile: false, logLevel: "error", cacheDir,
    resolve: { dedupe: ["three", "@logans-world/simulation"] },
    server: { host: "127.0.0.1", port, fs: { allow: [repo] } },
  });
  await server.listen();
  const url = "http://127.0.0.1:" + server.httpServer.address().port;
  return { url, async close() { await server.close(); rmSync(cacheDir, { recursive: true, force: true }); } };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await serve(5188)).url + page);
