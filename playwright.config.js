// @ts-check
const { defineConfig, devices } = require("@playwright/test");

/**
 * La app es un sitio estático: los tests corren contra el mismo árbol de archivos
 * que publica GitHub Pages, servido con `python3 -m http.server`.
 * No hay build ni bundle, así que testear no altera el artefacto publicado.
 */
module.exports = defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:8099",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "python3 -m http.server 8099",
    url: "http://127.0.0.1:8099/",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
