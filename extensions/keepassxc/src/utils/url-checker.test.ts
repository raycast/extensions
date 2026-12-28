import { describe, expect, it } from "vitest";

import { isValidUrl } from "./url-checker";

describe("isValidUrl", () => {
  it("accepts a full URL", () => {
    expect(isValidUrl("https://github.com")).toBe(true);
  });

  // a favicon can only be fetched for a full URL
  it.each(["", "github.com"])("rejects %j", (text) => {
    expect(isValidUrl(text)).toBe(false);
  });
});
