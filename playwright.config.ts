import { defineConfig } from "@playwright/test";

// The suites serve apps/web/dist themselves, so build first.
// CHROME_PATH picks a browser. ARENA_SWIFTSHADER=1 selects the software renderer.
const software = process.env.ARENA_SWIFTSHADER === "1";

export default defineConfig({
  testDir: "tests/e2e",
  // One game at a time. A software renderer has no room for two.
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: {
    // With CHROME_PATH set, each suite sets the same options itself.
    launchOptions: {
      args: software
        ? [
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--use-gl=swiftshader",
            "--enable-unsafe-swiftshader",
          ]
        : [],
    },
  },
});
