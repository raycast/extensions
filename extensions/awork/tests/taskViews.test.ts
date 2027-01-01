import { getTasks } from "../src/composables/FetchData";
import { fetchWithTimeout } from "../src/composables/HttpClient";
import { taskSources, taskViewQuery } from "../src/composables/TaskViews";
import { taskCounts, WidgetRequest } from "../src/composables/WidgetData";

jest.mock("@raycast/api", () => ({ getPreferenceValues: () => ({ showDoneTasks: true }) }), { virtual: true });
jest.mock("@raycast/utils", () => ({ showFailureToast: jest.fn() }));
jest.mock("../src/composables/WebClient", () => ({ baseURI: "https://api.awork.test" }));
jest.mock("../src/composables/HttpClient", () => ({ fetchWithTimeout: jest.fn() }));

const fetchMock = jest.mocked(fetchWithTimeout);
beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 2, 30, 0, 15));
  fetchMock.mockReset().mockImplementation(async () => Response.json([], { headers: { "aw-totalitems": "201" } }));
});
afterEach(() => {
  jest.useRealTimers();
});

it.each(taskSources)("matches the widget for %s on every page, even with Show done tasks enabled", async (view) => {
  const request = jest
    .fn<ReturnType<WidgetRequest>, Parameters<WidgetRequest>>()
    .mockResolvedValue(Response.json([], { headers: { "aw-totalitems": "201" } }));
  await taskCounts({ userId: "me", url: "https://workspace.awork.test", request }, new Date(), view);
  const [path, query] = request.mock.calls[0];
  const result = await getTasks("token", "", 100, { view })({ page: 1 });
  const url = new URL(String(fetchMock.mock.calls[0][0]));
  expect(url.pathname).toBe("/" + path);
  expect(Object.fromEntries(url.searchParams)).toEqual({ ...query, page: "2", pageSize: "100" });
  expect(result.hasMore).toBe(true);
});

it("retains the assignment window and open-project filter when searching by name or key", async () => {
  await getTasks("token", "A&B's + #1", 100, { view: "new" })({ page: 0 });
  const { searchParams } = new URL(String(fetchMock.mock.calls[0][0]));
  expect(searchParams.get("assignedOnFrom")).toBe(new Date(2026, 2, 24).toISOString());
  expect(searchParams.get("assignedOnTo")).toBe(new Date().toISOString());
  expect(searchParams.get("filterby")).toBe(
    "taskStatus/type ne 'done' and project/projectStatus/type ne 'closed' and " +
      "(substringof('A&B''s + #1',name) or substringof('A&B''s + #1',project/name) or substringof('A&B''s + #1', taskIdentifier))",
  );
});

it("only searches names in the private view and preserves the done preference outside named views", async () => {
  await getTasks("token", "Plan", 100, { view: "private" })({ page: 0 });
  await getTasks("token", "", 100)({ page: 0 });
  await getTasks("token", "", 100, "project-id")({ page: 0 });
  await getTasks("token", "", 100, "private")({ page: 0 });
  const filters = fetchMock.mock.calls.map(([url]) => new URL(String(url)).searchParams.get("filterby"));
  expect(filters).toEqual(["taskStatus/type ne 'done' and substringof('Plan',name)", null, null, null]);
});

it.each([
  [new Date(2026, 2, 30, 23, 59, 59, 999), new Date(2026, 2, 24)],
  [new Date(2026, 9, 26, 0), new Date(2026, 9, 20)],
  [new Date(2026, 0, 1, 21), new Date(2025, 11, 26)],
])("includes exactly seven local dates through %s", (now, start) => {
  const { query } = taskViewQuery("new", now);
  expect(query.assignedOnFrom).toBe(start.toISOString());
  expect(query.assignedOnTo).toBe(now.toISOString());
});
