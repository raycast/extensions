import { Children, isValidElement, type ReactNode } from "react";
import { expect, it, vi } from "vitest";
import Command from "../src/menu-bar";

const { run, refresh, launch, receiver } = vi.hoisted(() => ({
  run: vi.fn(),
  refresh: vi.fn(),
  launch: vi.fn(),
  receiver: { power: "on", muted: false, volume: 12 },
}));

vi.mock("@raycast/api", () => ({
  Color: {},
  Icon: {},
  MenuBarExtra: Object.assign(() => null, { Section: "section", Item: "item" }),
  launchCommand: launch,
  LaunchType: { UserInitiated: "user" },
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useCallback: (callback: unknown) => callback,
}));
vi.mock("../src/lib/use-receiver", () => ({
  useReceiver: () => ({
    status: receiver,
    favorites: ["CD", "SERVER"],
    run,
    refresh,
  }),
}));

function controls() {
  const menu = Command({} as Parameters<typeof Command>[0]);
  const actions = new Map<string, () => Promise<void>>();
  function visit(node: ReactNode) {
    if (
      !isValidElement<{
        title: string;
        onAction?: () => Promise<void>;
        children?: ReactNode;
      }>(node)
    )
      return;
    if (node.props.onAction) actions.set(node.props.title, node.props.onAction);
    Children.forEach(node.props.children, visit);
  }
  visit(menu);
  return { actions, title: menu.props.title };
}

it("wires each menu item to the intended command and displays the refreshed volume", async () => {
  const { actions, title } = controls();
  expect(title).toBe("12");
  for (const [label, command] of Object.entries({
    Standby: "PWSTANDBY",
    "Volume up": "MVUP",
    "Volume down": "MVDOWN",
    "Mute on": "MUON",
    CD: "SICD",
    "Music Server": "SISERVER",
  })) {
    await actions.get(label)!();
    expect(run).toHaveBeenLastCalledWith(command);
  }
  await actions.get("Refresh")!();
  expect(refresh).toHaveBeenCalledOnce();
  await actions.get("Sleep Timer")!();
  expect(launch).toHaveBeenCalledWith({
    name: "set-sleep-timer",
    type: "user",
  });
  receiver.volume = 11;
  receiver.muted = true;
  expect(controls().title).toBe("11");
  await controls().actions.get("Mute off")!();
  expect(run).toHaveBeenLastCalledWith("MUOFF");
  receiver.power = "standby";
  await controls().actions.get("Power on")!();
  expect(run).toHaveBeenLastCalledWith("PWON");
});
