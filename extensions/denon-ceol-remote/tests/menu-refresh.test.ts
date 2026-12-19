import { expect, it, vi } from "vitest";
import {
  refreshMenu,
  saveMenuStatus,
  loadMenuStatus,
} from "../src/lib/menu-refresh";

const launch = vi.hoisted(() => vi.fn());
vi.mock("@raycast/api", () => ({
  Cache: Map,
  launchCommand: launch,
  LaunchType: { Background: "background" },
}));

it("updates an existing menu in the background without opening an unused menu", async () => {
  const status = { power: "on", volume: 17, muted: false } as const;
  await refreshMenu(status);
  expect(launch).not.toHaveBeenCalled();
  saveMenuStatus(null);
  await refreshMenu(status);
  expect(loadMenuStatus()).toEqual(status);
  expect(launch).toHaveBeenCalledWith({
    name: "menu-bar",
    type: "background",
    context: { useSnapshot: true },
  });
  launch.mockRejectedValueOnce(new Error("Disabled"));
  await expect(refreshMenu()).resolves.toBeUndefined();
  expect(launch).toHaveBeenLastCalledWith({
    name: "menu-bar",
    type: "background",
    context: { useSnapshot: false },
  });
});
