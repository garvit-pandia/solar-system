import { defineConfig } from "@playwright/test";

const PORT = 5176;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: `http://localhost:${PORT}/`,
    launchOptions: {
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
  },
  webServer: {
    // The dev server, because the checks use the dev-only window.__solar hook.
    command: "npm run dev",
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
  },
});
