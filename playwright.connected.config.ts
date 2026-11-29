import { defineConfig } from "@playwright/test";
process.loadEnvFile(".env.development.local");
if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname,
  )
)
  throw new Error("Connected tests only run against local Supabase.");
export default defineConfig({
  testDir: "./tests/connected",
  workers: 1,
  timeout: 240000,
  use: {
    baseURL: "http://localhost:3000",
    browserName: "chromium",
    channel: process.platform === "darwin" ? "chrome" : undefined,
    trace: "off",
    screenshot: "only-on-failure",
  },
});
