import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { environment, LocalStorage } from "@raycast/api";
import { readHistory, recordActivity } from "../src/composables/ActivityHistory";
import { recentActivity, RecentOptions } from "../src/composables/RecentActivity";
import { WidgetRequest } from "../src/composables/WidgetData";

jest.mock("@raycast/api", () => ({ environment: {}, LocalStorage: { getItem: jest.fn(), setItem: jest.fn() } }), {
  virtual: true,
});
jest.mock("../src/composables/WebClient", () => ({}));

const request = jest.fn<ReturnType<WidgetRequest>, Parameters<WidgetRequest>>();
const session = { request, userId: "me", url: "https://workspace.awork.test" };
const options: RecentOptions = {
  activitySource: "tracked",
  show: "both",
  itemCount: "3",
  includeClosed: false,
  includeCompleted: false,
};
const project = { id: "123e4567-e89b-42d3-a456-426614174000", name: "Website", isBillableByDefault: true };
const task = {
  id: "223e4567-e89b-42d3-a456-426614174000",
  name: "Home",
  projectId: project.id,
  project,
  typeOfWorkId: "work",
};
const privateTask = { id: "323e4567-e89b-42d3-a456-426614174000", name: "Review", description: "do not cache" };
beforeEach(async () => {
  jest.resetAllMocks();
  Object.assign(environment, { supportPath: await mkdtemp(join(tmpdir(), "awork-activity-")) });
  const storage = new Map<string, string>([["userId", "me"]]);
  jest.mocked(LocalStorage.getItem).mockImplementation(async (key) => storage.get(key));
  jest.mocked(LocalStorage.setItem).mockImplementation(async (key, value) => {
    storage.set(key, String(value));
  });
});
afterEach(async () => rm(environment.supportPath, { force: true, recursive: true }));

it("orders by time entries, deduplicates items across pages, and restores the correct booking context", async () => {
  request.mockImplementation(async (path, query) => {
    if (path === "timeentries") {
      return query?.page === "1"
        ? Response.json(Array(40).fill({ taskId: task.id, projectId: project.id }))
        : Response.json([{ task: privateTask }]);
    }
    if (path === "projects") return Response.json([project]);
    return Response.json(query?.filterby.includes(privateTask.id) ? [privateTask] : [task]);
  });
  const result = await recentActivity(session, options);
  expect(result).toMatchObject([
    {
      kind: "task",
      name: "Home",
      projectId: project.id,
      projectName: "Website",
      isBillable: true,
      typeOfWorkId: "work",
    },
    { kind: "project", name: "Website", projectId: project.id },
    { kind: "task", name: "Review", isBillable: false },
  ]);
  expect(result[2].projectId).toBeUndefined();
  expect(result[2]).not.toHaveProperty("description");
  expect(request.mock.calls[0][1]).toMatchObject({
    filterby: "userId eq guid'me'",
    orderby: "startDateUtc desc, startTimeUtc desc, createdOn desc",
  });
  expect(request).toHaveBeenCalledTimes(5);
});

it("stops after the latest 200 time entries when fewer open items exist than the limit", async () => {
  request.mockImplementation(async (path) =>
    path === "timeentries"
      ? Response.json(Array(40).fill({ taskId: task.id }), { headers: { "aw-totalitems": "4000" } })
      : Response.json(path === "projects" ? [] : [task]),
  );
  const result = await recentActivity(session, { ...options, show: "tasks" });
  expect(result.map((item) => item.name)).toEqual(["Home"]);
  expect(request.mock.calls.filter(([path]) => path === "timeentries").map(([, query]) => query?.page)).toEqual([
    "1",
    "2",
    "3",
    "4",
    "5",
  ]);
});

it("merges recent updates by timestamp, dropping entries beyond the shared limit", async () => {
  request
    .mockResolvedValueOnce(
      Response.json([
        { ...project, updatedOn: "2026-01-02" },
        { id: "other", updatedOn: "2025-01-01" },
      ]),
    )
    .mockResolvedValueOnce(
      Response.json([
        { ...privateTask, updatedOn: "2026-01-03" },
        { ...task, updatedOn: "2026-01-01" },
      ]),
    );
  const result = await recentActivity(session, { ...options, activitySource: "updated" });
  expect(result.map((item) => item.name)).toEqual(["Review", "Website", "Home"]);
  expect(request.mock.calls[0][1]?.filterby).toBe("projectStatus/type ne 'closed'");
  expect(request.mock.calls[1][1]?.filterby).toBe(
    "taskStatus/type ne 'done' and (projectId eq null or project/projectStatus/type ne 'closed')",
  );
});

it("can include completed tasks and closed projects without querying the hidden type", async () => {
  request.mockResolvedValueOnce(Response.json([]));
  await recentActivity(session, {
    ...options,
    show: "tasks",
    activitySource: "updated",
    includeClosed: true,
    includeCompleted: true,
    itemCount: "12",
  });
  expect(request.mock.calls).toEqual([
    ["me/allavailabletasks", { page: "1", pageSize: "12", orderby: "updatedOn desc" }],
  ]);
});

it("keeps both activities when a command and a widget write to the same history concurrently", async () => {
  const first = { kind: "project", id: project.id } as const;
  const second = { kind: "task", id: task.id } as const;
  // Separate module instances share Raycast storage but cannot coordinate via in-memory state.
  await jest.isolateModulesAsync(async () => {
    const widget = await import("../src/composables/ActivityHistory");
    await Promise.all([recordActivity(first), widget.recordActivity(second)]);
  });
  const history = await readHistory("me");
  expect(history).toHaveLength(2);
  expect(history).toEqual(expect.arrayContaining([first, second]));
  expect(await readdir(environment.supportPath)).toEqual([]);
});

it("releases the history lock on a failed write without disturbing a running token refresh", async () => {
  const refresh = join(environment.supportPath, "oauth-refresh.lock");
  await mkdir(join(refresh, "owner"), { recursive: true });
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  try {
    jest.mocked(LocalStorage.setItem).mockRejectedValueOnce(new Error("Storage unavailable"));
    await recordActivity({ kind: "project", id: project.id });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(await readdir(environment.supportPath)).toEqual(["oauth-refresh.lock"]);

    await recordActivity({ kind: "task", id: task.id });
    expect(await readHistory("me")).toEqual([{ kind: "task", id: task.id }]);
    expect(await readdir(refresh)).toEqual(["owner"]);
  } finally {
    warn.mockRestore();
  }
});

it("keeps local history per user, remembers only IDs and resolves current visible names", async () => {
  await recordActivity({ kind: "task", id: task.id });
  await recordActivity({ kind: "project", id: project.id });
  await recordActivity({ kind: "task", id: task.id });
  expect(await readHistory("me")).toEqual([
    { kind: "task", id: task.id },
    { kind: "project", id: project.id },
  ]);
  expect(await readHistory("other")).toEqual([]);
  request
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json([{ ...task, name: "New name" }]));
  const result = await recentActivity(session, { ...options, activitySource: "used" });
  expect(result.map((item) => item.name)).toEqual(["New name"]);
  expect(request.mock.calls[1][1]?.filterby).toContain(`id in (guid'${task.id}')`);
});

it.each(["{", '"text"', "null", '[null, 7, { "kind": "task" }]'])(
  "starts over from the damaged local history %s",
  async (saved) => {
    await LocalStorage.setItem("recent-activity:me", saved);
    expect(await readHistory("me")).toEqual([]);
    await recordActivity({ kind: "task", id: task.id });
    expect(await readHistory("me")).toEqual([{ kind: "task", id: task.id }]);
  },
);

it("doesn't request workspace-wide activity for an empty local history", async () => {
  expect(await recentActivity(session, { ...options, activitySource: "used" })).toEqual([]);
  expect(request).not.toHaveBeenCalled();
});
