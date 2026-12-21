import logTimeTool from "../src/tools/log-time";
import { getProject, getTasks } from "../src/composables/FetchData";
import { logTime } from "../src/logTime";

jest.mock("../src/composables/WebClient", () => ({ getTokens: async () => ({ accessToken: "token" }) }));
jest.mock("../src/composables/FetchData", () => ({ getProject: jest.fn(), getTasks: jest.fn() }));
jest.mock("../src/logTime", () => ({ logTime: jest.fn() }));

const projectId = "123e4567-e89b-42d3-a456-426614174000";
const taskId = "223e4567-e89b-42d3-a456-426614174000";
const input = { note: "", typeOfWorkId: "work", duration: "1h" };
const page = (data: unknown[]) => jest.fn().mockResolvedValue({ data, hasMore: false });
const bookedValues = () => jest.mocked(logTime).mock.calls[0][1];

beforeEach(() => jest.clearAllMocks());

it("uses the project's billable default when no task is given", async () => {
  jest.mocked(getProject).mockResolvedValue({ id: projectId, isBillableByDefault: true } as never);

  await logTimeTool({ ...input, projectId });

  expect(getTasks).not.toHaveBeenCalled();
  expect(getProject).toHaveBeenCalledWith("token", projectId);
  expect(bookedValues()).toMatchObject({ projectId, taskId: "none", isBillable: true });
});

it("uses the task's project default without loading the project", async () => {
  jest.mocked(getTasks).mockReturnValue(page([{ id: taskId, projectId, project: { isBillableByDefault: true } }]));

  await logTimeTool({ ...input, taskId });

  expect(getProject).not.toHaveBeenCalled();
  expect(bookedValues()).toMatchObject({ projectId: "none", taskId, isBillable: true });
});

it("books private tasks as non-billable", async () => {
  jest.mocked(getTasks).mockReturnValue(page([{ id: taskId }]));

  await logTimeTool({ ...input, taskId });

  expect(getProject).not.toHaveBeenCalled();
  expect(bookedValues()).toMatchObject({ isBillable: false });
});

it("does not book when the project's billable default cannot be loaded", async () => {
  jest.mocked(getProject).mockRejectedValue(new Error("Couldn't load project: HTTP error! status: 500"));

  await expect(logTimeTool({ ...input, projectId })).rejects.toThrow("Couldn't load project");
  expect(logTime).not.toHaveBeenCalled();
});
