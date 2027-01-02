import { defineConfig } from "@playwright/test";

// The suites serve apps/web/dist themselves, so build first.
// CHROME_PATH picks a browser. ARENA_SWIFTSHADER=1 selects the software renderer.
const software = process.env.ARENA_SWIFTSHADER === "1";

export default defineConfig({
  testDir: "tests/e2e",
  // Locally one game at a time. CI runners have 4 vCPUs, so
  // parallel workers cut runner minutes (issue #142);
  // PW_WORKERS overrides. Tests are independent: ephemeral
  // ports, fresh pages.
  workers: Number(process.env.PW_WORKERS) || (process.env.CI ? 8 : 1),
  fullyParallel: true,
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
