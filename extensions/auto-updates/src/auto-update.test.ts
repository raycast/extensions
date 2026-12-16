import { environment, LaunchType, LocalStorage } from "@raycast/api";
import { beforeEach, expect, test, vi } from "vitest";
import command from "./auto-update";
import { setAutoUpdateEnabled } from "./auto-update-setting";
import { runAutoUpdate } from "./updates/auto-update";

vi.mock("@raycast/api", () => {
  const stored = new Map<string, unknown>();
  return {
    environment: {},
    LaunchType: { UserInitiated: "userInitiated", Background: "background" },
    LocalStorage: {
      clear: async () => stored.clear(),
      getItem: async (key: string) => stored.get(key),
      setItem: async (key: string, value: unknown) => stored.set(key, value),
    },
    showHUD: vi.fn(),
    updateCommandMetadata: vi.fn(),
  };
});

vi.mock("./updates/auto-update", () => ({
  runAutoUpdate: vi.fn(async () => ({ installed: 0, waiting: 0, failedChecks: 0, failedInstalls: [] })),
  summarize: () => "",
}));

async function launch(launchType: LaunchType) {
  Object.assign(environment, { launchType });
  await command();
}

beforeEach(async () => {
  vi.mocked(runAutoUpdate).mockClear();
  await LocalStorage.clear();
});

test("installs nothing in the background until auto-update is turned on", async () => {
  await launch(LaunchType.Background);
  expect(runAutoUpdate).not.toHaveBeenCalled();
});

test("opening the command turns auto-update on without installing right away", async () => {
  await launch(LaunchType.UserInitiated);
  expect(runAutoUpdate).not.toHaveBeenCalled();

  await launch(LaunchType.Background);
  expect(runAutoUpdate).toHaveBeenCalledOnce();
});

test("stops installing once auto-update is turned off", async () => {
  await launch(LaunchType.UserInitiated);
  await setAutoUpdateEnabled(false);
  await launch(LaunchType.Background);
  expect(runAutoUpdate).not.toHaveBeenCalled();
});
