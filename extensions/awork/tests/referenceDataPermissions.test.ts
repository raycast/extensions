import { showFailureToast } from "@raycast/utils";
import {
  getProject,
  getProjectMembers,
  getTaskLists,
  getTaskStatuses,
  getTasks,
  getTimeEntryTasks,
} from "../src/composables/FetchData";
import { fetchWithTimeout } from "../src/composables/HttpClient";

jest.mock("@raycast/api", () => ({ getPreferenceValues: () => ({}) }), { virtual: true });
jest.mock("@raycast/utils", () => ({ showFailureToast: jest.fn() }));
jest.mock("../src/composables/WebClient", () => ({
  baseURI: "https://api.awork.test/api/v1",
  refreshToken: jest.fn(),
}));
jest.mock("../src/composables/HttpClient", () => ({ fetchWithTimeout: jest.fn() }));

const fetchWithTimeoutMock = jest.mocked(fetchWithTimeout);
const showFailureToastMock = jest.mocked(showFailureToast);

describe("reference-data permission handling", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("surfaces the task-list permission required by awork to AI tools", async () => {
    fetchWithTimeoutMock.mockResolvedValue(new Response(null, { status: 403 }));

    await expect(getTaskLists("token", "project-id", { throwOnError: true })).rejects.toThrow(
      "awork requires project-planning-data:read",
    );
    expect(showFailureToastMock).not.toHaveBeenCalled();
  });

  it("surfaces the project-member permission required by awork to AI tools", async () => {
    fetchWithTimeoutMock.mockResolvedValue(new Response(null, { status: 403 }));

    await expect(getProjectMembers("token", "project-id", { throwOnError: true })).rejects.toThrow(
      "awork requires project-master-data:read or project ownership",
    );
    expect(showFailureToastMock).not.toHaveBeenCalled();
  });

  it("surfaces task-status lookup failures to AI tools instead of returning no statuses", async () => {
    fetchWithTimeoutMock.mockResolvedValue(new Response(null, { status: 403 }));

    await expect(getTaskStatuses("token", "project-id", { throwOnError: true })).rejects.toThrow(
      "Couldn´t load task statuses",
    );
    expect(showFailureToastMock).not.toHaveBeenCalled();
  });

  it("keeps the existing form behavior for permission errors", async () => {
    fetchWithTimeoutMock.mockResolvedValue(new Response(null, { status: 403 }));

    await expect(getTaskLists("token", "project-id")).resolves.toEqual([]);
    expect(showFailureToastMock).toHaveBeenCalledTimes(1);
  });

  it("does not mistake a genuinely empty result for a permission error", async () => {
    fetchWithTimeoutMock.mockResolvedValue(Response.json([]));

    await expect(getProjectMembers("token", "project-id", { throwOnError: true })).resolves.toEqual([]);
  });

  it("still filters archived task lists and deactivated project members", async () => {
    fetchWithTimeoutMock
      .mockResolvedValueOnce(
        Response.json([
          { id: "active", name: "Backlog", isArchived: false },
          { id: "archived", name: "Old", isArchived: true },
        ]),
      )
      .mockResolvedValueOnce(
        Response.json([
          { id: "1", userId: "active", firstName: "Alice", isDeactivated: false, isExternal: false },
          { id: "2", userId: "inactive", firstName: "Bob", isDeactivated: true, isExternal: false },
        ]),
      );

    await expect(getTaskLists("token", "project-id", { throwOnError: true })).resolves.toMatchObject([
      { id: "active" },
    ]);
    await expect(getProjectMembers("token", "project-id", { throwOnError: true })).resolves.toMatchObject([
      { userId: "active" },
    ]);
  });

  it.each([
    [undefined, "/me/allavailabletasks"],
    ["private", "/me/privatetasks"],
  ])("finds private tasks without a project or task key via %s", async (scope, route) => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    fetchWithTimeoutMock.mockResolvedValue(
      Response.json([{ id, name: "Doctor's appointment", projectId: null, project: null, taskIdentifier: null }], {
        headers: { "aw-totalitems": "2" },
      }),
    );

    const result = await getTasks("token", "Doctor's appointment", 1, scope)({ page: 0 });
    const url = new URL(String(fetchWithTimeoutMock.mock.calls[0][0]));
    expect(url.pathname).toBe(`/api/v1${route}`);
    expect(url.searchParams.get("filterby")).toContain("substringof('Doctor''s appointment',name)");
    expect(url.searchParams.get("filterby")).toContain("taskstatus/type ne 'done'");
    expect(result.hasMore).toBe(true);
    expect(result.data[0]).toMatchObject({
      id,
      name: "Doctor's appointment",
      projectId: undefined,
      project: undefined,
      taskIdentifier: undefined,
    });
  });

  describe("time-entry task picker", () => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    const firstPage = Array.from({ length: 1000 }, (_, index) => ({ id: String(index), name: "Other task" }));
    const respond = (responses: Record<string, unknown[]>) =>
      fetchWithTimeoutMock.mockImplementation(async (input) => {
        const url = new URL(String(input));
        const key = url.searchParams.get("filterby")?.includes("id eq guid") ? "lookup" : url.pathname;
        return Response.json(responses[key] ?? []);
      });
    const requests = () => fetchWithTimeoutMock.mock.calls.map(([input]) => new URL(String(input)));

    it("includes private tasks beyond the first page of combined tasks", async () => {
      respond({
        "/api/v1/me/allavailabletasks": firstPage,
        "/api/v1/me/privatetasks": [{ id, name: "Private reminder" }],
      });

      const tasks = await getTimeEntryTasks("token");

      expect(tasks).toHaveLength(1001);
      expect(tasks[1000]).toMatchObject({ id, projectId: undefined, name: "Private reminder" });
    });

    it("includes a launched task that is missing from the loaded pages", async () => {
      respond({ "/api/v1/me/allavailabletasks": firstPage, lookup: [{ id, name: "Done task" }] });

      const tasks = await getTimeEntryTasks("token", undefined, id);

      expect(requests()[2].searchParams.get("filterby")).toBe(`id eq guid'${id}'`);
      expect(tasks).toHaveLength(1001);
      expect(tasks[0]).toMatchObject({ id, name: "Done task" });
    });

    it("keeps one entry for tasks returned by both lists", async () => {
      respond({
        "/api/v1/me/allavailabletasks": [{ id, name: "Reminder" }],
        "/api/v1/me/privatetasks": [{ id, name: "Reminder" }],
      });

      expect(await getTimeEntryTasks("token", undefined, id)).toHaveLength(1);
      expect(fetchWithTimeoutMock).toHaveBeenCalledTimes(2);
    });

    it("loads only project tasks when a project is selected", async () => {
      respond({ "/api/v1/projects/project-id/projecttasks": [{ id, name: "Project task", projectId: "project-id" }] });

      expect(await getTimeEntryTasks("token", "project-id")).toHaveLength(1);
      expect(requests().map((url) => url.pathname)).toEqual(["/api/v1/projects/project-id/projecttasks"]);
    });
  });

  it("loads a closed project by ID and surfaces failures", async () => {
    const projectUuid = "123e4567-e89b-42d3-a456-426614174000";
    fetchWithTimeoutMock.mockResolvedValueOnce(
      Response.json({ id: projectUuid, name: "Closed", isBillableByDefault: true, projectStatus: { type: "closed" } }),
    );

    expect(await getProject("token", projectUuid)).toMatchObject({ id: projectUuid, isBillableByDefault: true });
    const url = new URL(String(fetchWithTimeoutMock.mock.calls[0][0]));
    expect(url.pathname).toBe(`/api/v1/projects/${projectUuid}`);
    expect(url.search).toBe("");

    fetchWithTimeoutMock.mockResolvedValue(new Response(null, { status: 404 }));
    await expect(getProject("token", projectUuid)).rejects.toThrow("Couldn't load project");
    expect(showFailureToastMock).not.toHaveBeenCalled();
  });

  it("rejects project IDs that are not UUIDs before requesting anything", async () => {
    await expect(getProject("token", "../users?x=")).rejects.toThrow("not a valid UUID");
    expect(fetchWithTimeoutMock).not.toHaveBeenCalled();
  });

  it("loads a parent task regardless of the show-done preference", async () => {
    const parentTaskId = "123e4567-e89b-42d3-a456-426614174000";
    fetchWithTimeoutMock.mockResolvedValue(Response.json([]));

    await getTasks("token", parentTaskId, 1, "project-id", { includeDone: true, throwOnError: true })({ page: 0 });

    const requestedUrl = String(fetchWithTimeoutMock.mock.calls[0][0]);
    expect(requestedUrl).toContain("/projects/project-id/projecttasks?");
    expect(requestedUrl).toContain(`id%20eq%20guid%27${parentTaskId}%27`);
    expect(requestedUrl).not.toContain("taskstatus/type%20ne%20%27done%27");
  });

  it("surfaces parent-task lookup failures to the AI tool", async () => {
    fetchWithTimeoutMock.mockResolvedValue(new Response(null, { status: 403 }));

    await expect(
      getTasks("token", "123e4567-e89b-42d3-a456-426614174000", 1, "project-id", {
        includeDone: true,
        throwOnError: true,
      })({ page: 0 }),
    ).rejects.toThrow("HTTP error! status: 403");
    expect(showFailureToastMock).not.toHaveBeenCalled();
  });
});
