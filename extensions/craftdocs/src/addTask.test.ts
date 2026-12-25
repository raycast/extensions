import { getPreferenceValues, showHUD, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AddTask from "./addTask";

vi.mock("@raycast/api", () => ({
  environment: {},
  getPreferenceValues: vi.fn(),
  openExtensionPreferences: vi.fn(),
  showHUD: vi.fn(),
  showToast: vi.fn(),
  Toast: { Style: { Failure: "failure" } },
}));

vi.mock("@raycast/utils", () => ({ showFailureToast: vi.fn() }));

const fetchMock = vi.fn<typeof fetch>();
const apiUrl = "https://connect.craft.example/links/disposable/api/v1";
const run = (title = "Read the agenda") => AddTask({ arguments: { title } });

function expectUnconfirmedTask() {
  expect(showHUD).not.toHaveBeenCalled();
  expect(showFailureToast).toHaveBeenCalledWith(
    expect.objectContaining({ message: expect.stringContaining("Inbox before retrying") }),
    {
      title: "Could Not Confirm the Craft Task",
    },
  );
  expect(fetchMock).toHaveBeenCalledTimes(1);
}

describe("Quick Add Task", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(getPreferenceValues).mockReturnValue({ apiUrl, apiKey: "mock-key" });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("creates one Inbox task and confirms its returned ID", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ items: [{ id: "mock-task" }] }));

    await run("  Read the agenda  ");

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      new URL(`${apiUrl}/tasks`),
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer mock-key" },
        body: JSON.stringify({ tasks: [{ title: "Read the agenda", location: { type: "inbox" } }] }),
        signal: expect.any(AbortSignal),
      }),
    );
    expect(showHUD).toHaveBeenCalledWith("Task added to Craft Inbox");
    expect(showFailureToast).not.toHaveBeenCalled();
  });

  it("blocks empty titles and gives setup guidance when the connection is missing", async () => {
    await run("  ");
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Enter a Task Title" }));

    vi.mocked(getPreferenceValues).mockReturnValue({});
    await run();
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Connect the Craft API First",
        primaryAction: expect.objectContaining({ title: "Open Extension Preferences" }),
      }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([{ items: [] }, { items: [{ id: "" }] }, { items: [{ id: "first-task" }, { id: "second-task" }] }])(
    "requires exactly one nonempty task ID in %j",
    async (result) => {
      fetchMock.mockResolvedValueOnce(Response.json(result));
      await run();
      expectUnconfirmedTask();
    },
  );

  it("prompts an Inbox check after a request timeout", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    fetchMock.mockImplementationOnce(async (_url, options) => {
      controller.abort(new DOMException("Mock timeout", "TimeoutError"));
      throw options?.signal?.reason;
    });

    await run();

    expect(timeout).toHaveBeenCalledWith(15_000);
    expectUnconfirmedTask();
  });

  it("shows the same guidance on a provider rejection without showing the provider response", async () => {
    fetchMock.mockResolvedValueOnce(new Response("Mock provider internals", { status: 403 }));
    await run();
    expectUnconfirmedTask();
    expect(vi.mocked(showFailureToast).mock.calls[0][0]).not.toEqual(
      expect.objectContaining({ message: expect.stringContaining("Mock provider internals") }),
    );
  });
});
