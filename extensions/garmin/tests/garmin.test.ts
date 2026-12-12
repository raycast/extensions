import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
let prefs: { apiKey: string; region?: string } = { apiKey: "test-key-12345678" };

vi.mock("@raycast/api", () => ({
  Cache: class {
    get = (k: string) => store.get(k);
    set = (k: string, v: string) => void store.set(k, v);
  },
  getPreferenceValues: () => prefs,
}));

import { fmtDuration, garminGet, GarminError, hours, isoDate, sleepScore } from "../src/lib/garmin";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  store.clear();
  prefs = { apiKey: "test-key-12345678" };
  vi.restoreAllMocks();
});

describe("helpers", () => {
  it("formats local dates as yyyy-MM-dd", () => {
    expect(isoDate(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
  it("formats durations", () => {
    expect(fmtDuration(7 * 3600 + 5 * 60)).toBe("7h 05m");
    expect(fmtDuration(undefined)).toBe("0h 00m");
    expect(hours(5400)).toBe(1.5);
  });
  it("reads the overall sleep score, with fallback", () => {
    expect(sleepScore(undefined)).toBeUndefined();
    expect(sleepScore({ calendarDate: "x", sleepScores: { overall: { value: 82 } } })).toBe(82);
    expect(sleepScore({ calendarDate: "x", sleepScores: { rem: { value: 70 } } })).toBe(70);
  });
});

describe("garminGet", () => {
  it("exchanges the API key for a token, then sends it as Bearer", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ access_token: "tok1" }))
      .mockResolvedValueOnce(json([{ ok: true }]));
    const out = await garminGet("/x/y", { a: "1" });
    expect(out).toEqual([{ ok: true }]);
    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0];
    expect(String(tokenUrl)).toBe(
      "https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token",
    );
    expect((tokenInit?.headers as Record<string, string>).Authorization).toBe("ApiKey test-key-12345678");
    const [dataUrl, dataInit] = fetchMock.mock.calls[1];
    expect(String(dataUrl)).toBe("https://personal.connectapi.garmin.com/x/y?a=1");
    expect((dataInit?.headers as Record<string, string>).Authorization).toBe("Bearer tok1");
  });

  it("caches the token between calls", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ access_token: "tok1" }))
      .mockImplementation(async () => json({}));
    await garminGet("/a");
    await garminGet("/b");
    expect(fetchMock).toHaveBeenCalledTimes(3); // 1 token + 2 data
  });

  it("refreshes the token once on 401", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ access_token: "old" }))
      .mockResolvedValueOnce(new Response("", { status: 401 }))
      .mockResolvedValueOnce(json({ access_token: "new" }))
      .mockResolvedValueOnce(json({ done: true }));
    await expect(garminGet("/a")).resolves.toEqual({ done: true });
    expect((fetchMock.mock.calls[3][1]?.headers as Record<string, string>).Authorization).toBe("Bearer new");
  });

  it("uses the China host when configured", async () => {
    prefs = { apiKey: "test-key-12345678", region: "cn" };
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ access_token: "t" }))
      .mockResolvedValueOnce(json({}));
    await garminGet("/a");
    expect(String(fetchMock.mock.calls[0][0])).toContain("garmin.cn");
  });

  it("fails with kind no-key when the key is missing", async () => {
    prefs = { apiKey: "  " };
    await expect(garminGet("/a")).rejects.toMatchObject({ kind: "no-key" });
  });

  it("fails with kind auth when Garmin rejects the key", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("", { status: 401 }));
    const err = await garminGet("/a").catch((e) => e);
    expect(err).toBeInstanceOf(GarminError);
    expect(err.kind).toBe("auth");
  });
});
