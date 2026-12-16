import { expect, test, vi } from "vitest";
import { checkForUpdates, findBlocker, installUpdate } from ".";
import { findFailure, runAutoUpdate, summarize } from "./auto-update";
import { HomebrewUpdate } from "./types";

vi.mock(".");

function update(token: string): HomebrewUpdate {
  return {
    source: "homebrew",
    kind: "cask",
    id: token,
    token,
    name: token,
    homepage: "https://example.com",
    installedVersion: "1.0",
    newVersion: "2.0",
    appPaths: [],
  };
}

test("leaves blocked apps alone and keeps going after a failed install", async () => {
  const [running, broken, healthy] = [update("running"), update("broken"), update("healthy")];
  vi.mocked(checkForUpdates).mockResolvedValue({ updates: [running, broken, healthy], failures: [] });
  vi.mocked(findBlocker).mockImplementation(async ({ id }) => (id === "running" ? "running" : undefined));
  vi.mocked(installUpdate).mockImplementation(async ({ id }) => {
    if (id === "broken") throw new Error("Needs a password");
    return "installed";
  });

  const run = await runAutoUpdate();

  expect(vi.mocked(installUpdate).mock.calls.map(([installed]) => installed.id)).toEqual(["broken", "healthy"]);
  expect(summarize(run)).toBe("1 updated, 1 waiting, 1 failed");
  expect(findFailure(run, broken)?.reason).toBe("Needs a password");
  expect(findFailure(run, { ...broken, newVersion: "3.0" })).toBeUndefined();
});
