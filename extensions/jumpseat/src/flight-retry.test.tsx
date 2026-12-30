import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { JumpseatApiError } from "./api";
import Friends from "./friends-upcoming-flights";
import Personal from "./upcoming-flights";

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  reconnect: vi.fn(),
  toast: vi.fn(),
  revalidate: vi.fn(),
  usePromise: vi.fn(),
  environment: { launchType: "userInitiated" },
}));
vi.mock("./oauth", () => ({
  startJumpseatCommand: mocks.start,
  reconnectJumpseat: mocks.reconnect,
  JumpseatAuthenticationError: class extends Error {},
}));
vi.mock("./command-authorization", () => ({
  withJumpseatAuthorization: (component: unknown) => component,
}));
vi.mock("@raycast/utils", () => ({
  usePromise: mocks.usePromise,
  showFailureToast: mocks.toast,
}));
vi.mock("@raycast/api", () => ({
  environment: mocks.environment,
  LaunchType: { Background: "background" },
  Action: "action",
  ActionPanel: "actions",
  Icon: {},
  openExtensionPreferences: vi.fn(),
  List: Object.assign(
    ({
      children,
      searchBarAccessory,
    }: {
      children: React.ReactNode;
      searchBarAccessory?: React.ReactNode;
    }) => (
      <>
        {searchBarAccessory}
        {children}
      </>
    ),
    {
      Dropdown: Object.assign(
        ({ children }: { children: React.ReactNode }) => children,
        { Item: "item" },
      ),
      EmptyView: ({ actions }: { actions: React.ReactNode }) => actions,
    },
  ),
}));

let renderer: ReactTestRenderer;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.resetAllMocks();
  mocks.environment.launchType = "userInitiated";
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  vi.unstubAllGlobals();
});

async function renderFailure(kind: string, status: number) {
  const error = new JumpseatApiError("Could not load", status);
  mocks.usePromise.mockReturnValue({
    error,
    isLoading: false,
    revalidate: mocks.revalidate,
  });
  await act(async () => {
    renderer = create(kind === "friends" ? <Friends /> : <Personal />);
  });
  if (kind === "past") {
    await act(async () =>
      renderer.root
        .findByProps({ tooltip: "Show Flights" })
        .props.onChange("past"),
    );
  }
  await mocks.usePromise.mock.lastCall?.[2].onError(error);
}

it.each(["personal", "past", "friends"])(
  "shares 401 sign-in between toast and empty view for %s",
  async (kind) => {
    await renderFailure(kind, 401);
    expect(mocks.start).not.toHaveBeenCalled();
    const action = mocks.toast.mock.calls[0][1].primaryAction;
    expect(action.title).toBe("Retry");
    const hide = vi.fn();
    await action.onAction({ hide });
    expect(hide).toHaveBeenCalledOnce();
    expect(mocks.start).toHaveBeenCalledOnce();
    expect(mocks.start).toHaveBeenCalledBefore(mocks.revalidate);
    expect(mocks.revalidate).toHaveBeenCalledOnce();
    await renderer.root.findByProps({ title: "Try Again" }).props.onAction();
    expect(mocks.start).toHaveBeenCalledTimes(2);
    expect(mocks.revalidate).toHaveBeenCalledTimes(2);
    expect(mocks.reconnect).not.toHaveBeenCalled();
  },
);

it("does not reload or expose a raw sign-in failure after cancellation", async () => {
  mocks.start.mockRejectedValue(new Error("private detail"));
  await renderFailure("personal", 401);
  await mocks.toast.mock.calls[0][1].primaryAction.onAction({ hide: vi.fn() });
  expect(mocks.start).toHaveBeenCalledOnce();
  expect(mocks.revalidate).not.toHaveBeenCalled();
  expect(mocks.toast.mock.calls[1][0].message).toContain(
    "Sign-in did not finish",
  );
});

it("reconnects an older grant only for past flight access", async () => {
  await renderFailure("past", 403);
  const action = mocks.toast.mock.calls[0][1].primaryAction;
  expect(action.title).toBe("Reconnect Jumpseat");
  await action.onAction({ hide: vi.fn() });
  await renderer.root
    .findByProps({ title: "Reconnect Jumpseat" })
    .props.onAction();
  expect(mocks.reconnect).toHaveBeenCalledTimes(2);
  expect(mocks.revalidate).toHaveBeenCalledTimes(2);
  expect(mocks.start).not.toHaveBeenCalled();
});

it.each([403, 503])("only reloads on ordinary %s errors", async (status) => {
  await renderFailure("friends", status);
  await mocks.toast.mock.calls[0][1].primaryAction.onAction({ hide: vi.fn() });
  expect(mocks.revalidate).toHaveBeenCalledOnce();
  expect(mocks.start).not.toHaveBeenCalled();
  expect(mocks.reconnect).not.toHaveBeenCalled();
});

it("keeps background failures silent", async () => {
  mocks.environment.launchType = "background";
  await renderFailure("personal", 401);
  expect(mocks.toast).not.toHaveBeenCalled();
  expect(mocks.start).not.toHaveBeenCalled();
});
