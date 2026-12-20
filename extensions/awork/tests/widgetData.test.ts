import type { Cache } from "@raycast/api";
import { fetchWithTimeout } from "../src/composables/HttpClient";
import { getTokens, refreshToken } from "../src/composables/WebClient";
import {
  progress,
  taskCounts,
  trackedSeconds,
  WidgetError,
  WidgetRequest,
  widgetSession,
} from "../src/composables/WidgetData";

jest.mock("../src/composables/WebClient", () => ({
  baseURI: "https://api.awork.test",
  getTokens: jest.fn(),
  refreshToken: jest.fn(),
}));
jest.mock("../src/composables/HttpClient", () => ({ fetchWithTimeout: jest.fn() }));

const request = jest.fn<ReturnType<WidgetRequest>, Parameters<WidgetRequest>>();
const session = { request, userId: "me", url: "https://workspace.awork.test" };
const now = new Date(2026, 0, 1, 1);
const result = (data: unknown[], count?: number) =>
  Response.json(data, { headers: count === undefined ? {} : { "aw-totalitems": String(count) } });
beforeEach(() => jest.resetAllMocks());

it("keeps background sign-in silent and retries simultaneous unauthorized reads with a single refresh", async () => {
  const token = { accessToken: "old", updatedAt: new Date(), isExpired: () => false };
  jest.mocked(getTokens).mockResolvedValue(token);
  jest.mocked(refreshToken).mockResolvedValue({ ...token, accessToken: "new" });
  jest.mocked(fetchWithTimeout).mockImplementation(async (url, init) => {
    if (String(url).endsWith("/me")) return Response.json({ id: "me", workspace: { url: "workspace.awork.test/" } });
    return (init?.headers as Record<string, string>).Authorization === "Bearer new"
      ? result([], 0)
      : new Response(null, { status: 401 });
  });
  const auth = await widgetSession(new AbortController().signal);
  expect(auth.url).toBe(session.url);
  await taskCounts(auth, now, "all");
  expect(getTokens).toHaveBeenCalledWith({ allowUserInteraction: false });
  expect(refreshToken).toHaveBeenCalledTimes(1);
  expect(refreshToken).toHaveBeenCalledWith({ allowUserInteraction: false });
});

it("keeps a failed background refresh distinct from being signed out", async () => {
  jest.mocked(getTokens).mockRejectedValue(new Error("Request timed out"));
  const failure = await widgetSession(new AbortController().signal).catch((error) => error);
  expect(failure).not.toBeInstanceOf(WidgetError);
  expect(fetchWithTimeout).not.toHaveBeenCalled();
});

it.each(["{", '"text"', "{}"])("replaces the damaged cached account %s with a fresh lookup", async (saved) => {
  jest.mocked(getTokens).mockResolvedValue({ accessToken: "token", updatedAt: new Date(), isExpired: () => false });
  jest.mocked(fetchWithTimeout).mockResolvedValue(Response.json({ id: "me", workspace: { url: session.url } }));
  const store = new Map<string, string>();
  const cache = { get: () => saved, remove: jest.fn(), set: (key: string, value: string) => store.set(key, value) };
  const auth = await widgetSession(new AbortController().signal, cache as unknown as Cache);
  expect(auth).toMatchObject({ userId: "me", url: session.url });
  expect(JSON.parse(store.get("account")!)).toEqual({
    userId: "me",
    url: session.url,
    fingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
});

it("never loads widget data when signed out", async () => {
  await expect(widgetSession(new AbortController().signal)).rejects.toMatchObject({ status: 401 });
  expect(fetchWithTimeout).not.toHaveBeenCalled();
});

it("counts the three Stream Deck views using total headers and the local assignment window", async () => {
  request
    .mockResolvedValueOnce(result([], 0))
    .mockResolvedValueOnce(result([], 13))
    .mockResolvedValueOnce(result([], 5));
  expect(await taskCounts(session, now, "all")).toEqual([
    { source: "new", count: 0 },
    { source: "my-tasks", count: 13 },
    { source: "private", count: 5 },
  ]);
  const assigned = {
    page: "1",
    pageSize: "1",
    filterby: "taskStatus/type ne 'done' and project/projectStatus/type ne 'closed'",
  };
  expect(request.mock.calls).toEqual([
    [
      "me/assignedtasks",
      {
        ...assigned,
        assignedOnFrom: new Date(2025, 11, 26).toISOString(),
        assignedOnTo: now.toISOString(),
      },
    ],
    ["me/assignedtasks", assigned],
    ["me/privatetasks", { ...assigned, filterby: "taskStatus/type ne 'done'" }],
  ]);
});

it("only loads the requested view and counts all pages without a total header", async () => {
  request
    .mockResolvedValueOnce(result([{}]))
    .mockResolvedValueOnce(result(Array(1000).fill({})))
    .mockResolvedValueOnce(result([{}, {}]));
  expect(await taskCounts(session, now, "private")).toEqual([{ source: "private", count: 1002 }]);
  expect(request.mock.calls.map(([path, query]) => [path, query?.page])).toEqual([
    ["me/privatetasks", "1"],
    ["me/privatetasks", "1"],
    ["me/privatetasks", "2"],
  ]);
});

it("sums positive booked durations across pages from local midnight to the next day", async () => {
  request
    .mockResolvedValueOnce(result([{ duration: 3600 }, { duration: null }, { duration: -1 }, {}], 1001))
    .mockResolvedValueOnce(result([{ duration: 1800 }], 1001));
  expect(await trackedSeconds(session, new Date(2026, 11, 31, 23, 59))).toBe(5400);
  expect(request.mock.calls[0][1]?.filterby).toBe(
    "userId eq guid'me' and startDateLocal ge datetime'2026-12-31T00:00:00' and startDateLocal lt datetime'2027-01-01T00:00:00'",
  );
});

it("reports a rejected date filter instead of guessing the day from UTC dates", async () => {
  request.mockRejectedValueOnce(new WidgetError(400));
  await expect(trackedSeconds(session, new Date(2026, 2, 29, 12))).rejects.toMatchObject({ status: 400 });
  expect(request).toHaveBeenCalledTimes(1);
});

it("keeps access errors distinct from a day without bookings", async () => {
  request.mockRejectedValueOnce(new WidgetError(403));
  await expect(trackedSeconds(session, now)).rejects.toMatchObject({ status: 403 });
  expect(request).toHaveBeenCalledTimes(1);
});

it("caps the ring without hiding overtime and accepts decimal commas", () => {
  expect(progress(9 * 3600, "7,5")).toEqual({ value: "9:00", fraction: 1, subtitle: "120% of 7.5 h" });
  expect(progress(23040, "")).toEqual({ value: "6:24", fraction: 0.8, subtitle: "80% of 8 h" });
  expect(progress(0, "invalid").value).toBe("0:00");
});

it("does not retry the old account's data request under a new identity", async () => {
  const token = { accessToken: "one", updatedAt: new Date(), isExpired: () => false };
  jest.mocked(getTokens).mockResolvedValue(token);
  jest.mocked(refreshToken).mockResolvedValue({ ...token, accessToken: "two" });
  jest
    .mocked(fetchWithTimeout)
    .mockResolvedValueOnce(Response.json({ id: "one", workspace: { url: session.url } }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ id: "two", workspace: { url: session.url } }));
  const auth = await widgetSession(new AbortController().signal);
  await expect(auth.request("timeentries")).rejects.toMatchObject({ status: 403 });
  expect(fetchWithTimeout).toHaveBeenCalledTimes(3);
  expect(String(jest.mocked(fetchWithTimeout).mock.calls[2][0])).toMatch(/\/me$/);
});
