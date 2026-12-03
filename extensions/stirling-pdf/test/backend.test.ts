import { expect, test } from "vitest";
import { ConfigError, resolveBackend } from "../src/lib/backend";

test("each backend uses only its own key", () => {
  const keys = { cloudApiKey: " cloud-key ", selfHostedUrl: "http://nas:8080", selfHostedApiKey: "home-key" };
  expect(resolveBackend({ backend: "cloud", ...keys })).toEqual({
    kind: "cloud",
    baseUrl: "https://api.stirling.com",
    apiKey: "cloud-key",
  });
  expect(resolveBackend({ backend: "selfHosted", ...keys })).toEqual({
    kind: "selfHosted",
    baseUrl: "http://nas:8080",
    apiKey: "home-key",
  });
});

test("a self-hosted server works without a key and never borrows the cloud key", () => {
  const backend = resolveBackend({ backend: "selfHosted", selfHostedUrl: "http://nas:8080", cloudApiKey: "cloud-key" });
  expect(backend.apiKey).toBeUndefined();
});

test.each([
  ["http://nas:8080/", "http://nas:8080"],
  [" https://example.com/pdf/ ", "https://example.com/pdf"],
  ["https://example.com/api/v1/", "https://example.com"],
  ["https://example.com/pdf/api?x=1#y", "https://example.com/pdf"],
])("normalizes %s", (selfHostedUrl, expected) => {
  expect(resolveBackend({ backend: "selfHosted", selfHostedUrl }).baseUrl).toBe(expected);
});

test.each([
  [{}],
  [{ backend: "cloud" }],
  [{ backend: "cloud", cloudApiKey: "  " }],
  [{ backend: "selfHosted" }],
  [{ backend: "selfHosted", selfHostedUrl: "nas:8080" }],
  [{ backend: "selfHosted", selfHostedUrl: "ftp://nas" }],
])("asks for the preferences with %o", (preferences) => {
  expect(() => resolveBackend(preferences)).toThrow(ConfigError);
});
