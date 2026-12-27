import { act, StrictMode } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withJumpseatAuthorization } from "./command-authorization";

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  environment: { launchType: "userInitiated", entryPointMode: "view" },
}));
vi.mock("./oauth", () => ({
  startJumpseatCommand: mocks.start,
  JumpseatAuthenticationError: class extends Error {},
}));
vi.mock("@raycast/api", () => ({
  environment: mocks.environment,
  LaunchType: { Background: "background" },
  Action: "action",
  ActionPanel: "actions",
  Icon: {},
  List: Object.assign(
    ({ children }: { children?: React.ReactNode }) => children ?? null,
    {
      EmptyView: ({ actions }: { actions: React.ReactNode }) => actions,
    },
  ),
  MenuBarExtra: Object.assign(
    ({ children }: { children?: React.ReactNode }) => children ?? null,
    { Item: "action" },
  ),
}));

const flights = vi.fn(() => null);
const Command = withJumpseatAuthorization(flights);
let renderer: ReactTestRenderer;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.resetAllMocks();
  mocks.environment.entryPointMode = "view";
  mocks.environment.launchType = "userInitiated";
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  vi.unstubAllGlobals();
});

it.each(["menu-bar", "view"])(
  "waits for explicit retry after a rejected %s sign-in",
  async (mode) => {
    mocks.environment.entryPointMode = mode;
    mocks.start
      .mockRejectedValueOnce(new Error("cancelled"))
      .mockResolvedValue(undefined);
    await act(async () => {
      renderer = create(
        <StrictMode>
          <Command />
        </StrictMode>,
      );
    });
    await act(async () =>
      renderer.update(
        <StrictMode>
          <Command />
        </StrictMode>,
      ),
    );
    expect(mocks.start).toHaveBeenCalledOnce();
    expect(flights).not.toHaveBeenCalled();
    const retry = renderer.root.findByProps({ title: "Try Again" });
    await act(async () => retry.props.onAction());
    expect(mocks.start).toHaveBeenCalledTimes(2);
    expect(flights).toHaveBeenCalled();
  },
);

it("keeps a signed-out background menu quiet", async () => {
  mocks.environment.entryPointMode = "menu-bar";
  mocks.environment.launchType = "background";
  mocks.start.mockRejectedValue(new Error("signed out"));
  await act(async () => {
    renderer = create(<Command />);
  });
  expect(renderer.toJSON()).toBeNull();
  expect(flights).not.toHaveBeenCalled();
  expect(mocks.start).toHaveBeenCalledOnce();
});
