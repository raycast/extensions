import { afterEach, describe, expect, it, vi } from "vitest";
import { getAuthLocale, requestEmailMagicLink } from "../auth";

describe("getAuthLocale", () => {
  it.each([
    ["en-US", "en"],
    ["uk-UA", "uk"],
    ["ar-SA", "ar"],
    ["zh-Hans-CN", "zh"],
    ["zh_TW", "zh"],
    ["de-DE", "en"],
  ])("maps %s to the %s site locale", (systemLocale, siteLocale) => {
    expect(getAuthLocale(systemLocale)).toBe(siteLocale);
  });
});

describe("requestEmailMagicLink", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends the locale with the sign-in request", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null));

    await requestEmailMagicLink("Reader@Example.com", "ar");

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body).toEqual({
      email: "reader@example.com",
      locale: "ar",
      clientId: "raycast",
    });
  });
});
