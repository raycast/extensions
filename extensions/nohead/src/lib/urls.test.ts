import { describe, expect, it } from "vitest"
import { providerId, webOrigin } from "./urls"

describe("webOrigin", () => {
  it.each([
    ["https://api.nohead.io", "https://app.nohead.io"],
    ["http://localhost:3001", "http://localhost:5173"],
  ])("puts %s's web app at %s", (api, web) => {
    expect(webOrigin(api)).toBe(web)
  })
})

describe("providerId", () => {
  it("keeps each API's sign-in apart", () => {
    const ids = [
      "https://api.nohead.io",
      "http://localhost:3001",
      "http://localhost:3002",
    ].map(providerId)
    expect(ids[0]).toBe("nohead")
    expect(new Set(ids).size).toBe(ids.length)
  })
})
