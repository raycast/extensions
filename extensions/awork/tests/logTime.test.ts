import { notifyWidgets } from "../src/composables/WidgetChanges";
import { getUnresolvedLaunchedTaskError, logTime } from "../src/logTime";
import { showFailureToast } from "@raycast/utils";
import { fetchWithTimeout } from "../src/composables/HttpClient";

jest.mock("../src/composables/WidgetChanges", () => ({ notifyWidgets: jest.fn() }));
jest.mock("@raycast/api", () => ({ LocalStorage: { getItem: jest.fn() }, showHUD: jest.fn() }), { virtual: true });
jest.mock("@raycast/utils", () => ({ showFailureToast: jest.fn() }));
jest.mock("../src/composables/FetchData", () => ({}));
jest.mock("../src/composables/WebClient", () => ({ baseURI: "https://api.awork.test" }));
jest.mock("../src/composables/HttpClient", () => ({ fetchWithTimeout: jest.fn() }));

const tasks = [
  { id: "private-task", name: "Private task", taskStatus: { type: "todo", icon: "" } },
  { id: "project-task", name: "Project task", projectId: "project-a", taskStatus: { type: "todo", icon: "" } },
];
const values = { note: "", typeOfWorkId: "work", date: null, duration: "1h", isBillable: false };
const request = jest.mocked(fetchWithTimeout);

beforeEach(() => {
  jest.mocked(notifyWidgets).mockClear();
  request.mockReset();
  request.mockResolvedValue(new Response(null, { status: 201 }));
});

it.each([
  ["project-a", "private-task"],
  ["project-b", "project-task"],
  ["project-a", "missing-task"],
  ["none", "missing-task"],
  ["none", "none"],
])("rejects project %s and task %s before sending a time entry", async (projectId, taskId) => {
  expect(await logTime("token", { ...values, projectId, taskId }, tasks)).toBe(false);
  expect(request).not.toHaveBeenCalled();
});

it.each<[string, string, string | undefined, string | undefined]>([
  ["project-a", "none", "project-a", undefined],
  ["none", "private-task", undefined, "private-task"],
  ["project-a", "project-task", "project-a", "project-task"],
  ["none", "project-task", "project-a", "project-task"],
])(
  "books project %s and task %s using their resolved IDs",
  async (projectId, taskId, expectedProject, expectedTask) => {
    expect(await logTime("token", { ...values, projectId, taskId }, tasks)).toBe(true);
    expect(notifyWidgets).toHaveBeenCalledWith("time");
    const body = JSON.parse(String(request.mock.calls[0][1]?.body));
    expect(body.projectId).toBe(expectedProject);
    expect(body.taskId).toBe(expectedTask);
  },
);

it.each<[string | undefined, boolean, string | undefined, boolean]>([
  ["launched-task", false, undefined, true],
  ["launched-task", false, "none", true],
  ["launched-task", true, "none", false],
  ["launched-task", false, "other-task", false],
  [undefined, false, "none", false],
  ["none", false, "none", false],
])("launched task %s (resolved: %s) with selection %s blocks submission: %s", (initial, resolved, taskId, blocked) => {
  expect(Boolean(getUnresolvedLaunchedTaskError(initial, resolved, taskId))).toBe(blocked);
});

it.each([
  ["none", "private-task", true],
  ["project-a", "project-task", false],
])("explains rejected bookings for project %s and task %s", async (projectId, taskId, mentionsProjectRule) => {
  request.mockResolvedValue(Response.json({ description: "Project is required." }, { status: 400 }));

  expect(await logTime("token", { ...values, projectId, taskId }, tasks)).toBe(false);
  expect(notifyWidgets).not.toHaveBeenCalled();
  const { message } = jest.mocked(showFailureToast).mock.lastCall?.[0] as Error;
  expect(message).toContain("Project is required.");
  expect(message.includes("requires a project for time tracking")).toBe(mentionsProjectRule);
});
