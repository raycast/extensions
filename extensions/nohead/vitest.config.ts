import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    // The tests' own time zone, behind UTC, where a date read as midnight
    // UTC would show the day before.
    env: { TZ: "America/New_York" },
  },
})
