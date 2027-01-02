import { getPreferenceValues, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { execa } from "execa";
import { ReactElement, useEffect } from "react";
import RepromptForm, { RepromptFormProps } from "~/components/RepromptForm";
import { useSession } from "~/context/session";
import { captureException } from "~/utils/development";
import useReprompt from "~/utils/hooks/useReprompt";

let mockPlatform: "macos" | "windows" = "macos";

jest.mock("react/jsx-runtime", () => ({
  Fragment: Symbol.for("react.fragment"),
  jsx: (type: unknown, props: Record<string, unknown>) => ({ type, props }),
  jsxs: (type: unknown, props: Record<string, unknown>) => ({ type, props }),
}));

jest.mock("@raycast/utils", () => ({
  showFailureToast: jest.fn(),
}));

jest.mock("execa", () => ({
  execa: jest.fn(),
}));

jest.mock("~/utils/platform", () => ({
  get platform() {
    return mockPlatform;
  },
}));

jest.mock("~/context/session", () => ({
  useSession: jest.fn(),
}));

const execaMock = jest.mocked(execa);
const showToastMock = jest.mocked(showToast);
const showFailureToastMock = jest.mocked(showFailureToast);
const useSessionMock = jest.mocked(useSession);
const useNavigationMock = jest.mocked(useNavigation);
const getPreferenceValuesMock = jest.mocked(getPreferenceValues);
const captureExceptionMock = jest.mocked(captureException);

function SetupReprompt(confirmMasterPassword: jest.Mock) {
  const push = jest.fn();
  const pop = jest.fn();
  const action = jest.fn();

  useNavigationMock.mockReturnValue({ push, pop } as unknown as ReturnType<typeof useNavigation>);
  useSessionMock.mockReturnValue({ confirmMasterPassword } as unknown as ReturnType<typeof useSession>);

  const trigger = useReprompt(action);
  trigger();

  const formElement = push.mock.calls[0][0] as ReactElement<RepromptFormProps>;
  return { onConfirm: formElement.props.onConfirm, pop, action };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPlatform = "macos";
  getPreferenceValuesMock.mockReturnValue({
    biometricUnlock: true,
  } as AllPreferences);
});

describe("useReprompt", () => {
  it("does not run the macOS launcher on Windows when submitting an empty password", async () => {
    mockPlatform = "windows";
    const confirmMasterPassword = jest.fn().mockResolvedValue(false);
    const { onConfirm, pop } = SetupReprompt(confirmMasterPassword);

    await onConfirm("");

    expect(execaMock).not.toHaveBeenCalled();
    expect(pop).not.toHaveBeenCalled();
    expect(showToastMock).toHaveBeenCalledWith(Toast.Style.Failure, "Failed to unlock vault", "Check your credentials");
  });

  it("does not run the macOS launcher when biometric unlock is disabled", async () => {
    mockPlatform = "macos";
    getPreferenceValuesMock.mockReturnValue({
      biometricUnlock: false,
    } as AllPreferences);
    const confirmMasterPassword = jest.fn().mockResolvedValue(false);
    const { onConfirm, pop } = SetupReprompt(confirmMasterPassword);

    await onConfirm("");

    expect(execaMock).not.toHaveBeenCalled();
    expect(pop).not.toHaveBeenCalled();
    expect(showToastMock).toHaveBeenCalledWith(Toast.Style.Failure, "Failed to unlock vault", "Check your credentials");
  });

  it("reopens Raycast and shows biometric guidance when macOS Touch ID confirmation fails", async () => {
    const confirmMasterPassword = jest.fn().mockResolvedValue(false);
    const { onConfirm, pop } = SetupReprompt(confirmMasterPassword);

    await onConfirm("");

    expect(execaMock).toHaveBeenCalledWith("open", ["-b", "com.raycast.macos"]);
    expect(pop).not.toHaveBeenCalled();
    expect(showToastMock).toHaveBeenCalledWith(
      Toast.Style.Failure,
      "Confirmation failed",
      "Enter your master password to confirm"
    );
  });

  it("reopens Raycast and pops navigation when macOS Touch ID confirmation succeeds", async () => {
    jest.useFakeTimers();
    const confirmMasterPassword = jest.fn().mockResolvedValue(true);
    const { onConfirm, pop, action } = SetupReprompt(confirmMasterPassword);

    await onConfirm("");
    jest.runAllTimers();

    expect(execaMock).toHaveBeenCalledWith("open", ["-b", "com.raycast.macos"]);
    expect(pop).toHaveBeenCalled();
    expect(action).toHaveBeenCalled();
    jest.useRealTimers();
  });

  it("surfaces a failure toast when confirmMasterPassword rejects unexpectedly", async () => {
    const error = new Error("hashing failed");
    const confirmMasterPassword = jest.fn().mockRejectedValue(error);
    const { onConfirm, pop } = SetupReprompt(confirmMasterPassword);

    await onConfirm("secret");

    expect(captureExceptionMock).toHaveBeenCalled();
    expect(showFailureToastMock).toHaveBeenCalledWith(error, { title: "Confirmation failed" });
    expect(execaMock).not.toHaveBeenCalled();
    expect(pop).not.toHaveBeenCalled();
  });

  it("cancels reopen, pop, and action when the form is dismissed while verification is pending", async () => {
    jest.useFakeTimers();
    let resolveConfirm!: (ok: boolean) => void;
    const confirmMasterPassword = jest.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        })
    );
    const { onConfirm, pop, action } = SetupReprompt(confirmMasterPassword);
    let active = true;

    const pending = onConfirm("", () => active);
    active = false;
    resolveConfirm(true);
    await pending;
    jest.runAllTimers();

    expect(execaMock).not.toHaveBeenCalled();
    expect(pop).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it("skips failure toast and reopen when the form is dismissed before verification fails", async () => {
    let resolveConfirm!: (ok: boolean) => void;
    const confirmMasterPassword = jest.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        })
    );
    const { onConfirm, pop } = SetupReprompt(confirmMasterPassword);
    let active = true;

    const pending = onConfirm("", () => active);
    active = false;
    resolveConfirm(false);
    await pending;

    expect(showToastMock).not.toHaveBeenCalled();
    expect(execaMock).not.toHaveBeenCalled();
    expect(pop).not.toHaveBeenCalled();
  });

  it("skips pop and action when the form is dismissed while reopening Raycast after Touch ID", async () => {
    jest.useFakeTimers();
    let resolveOpen!: () => void;
    execaMock.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveOpen = resolve;
        }) as unknown as ReturnType<typeof execa>
    );
    const confirmMasterPassword = jest.fn().mockResolvedValue(true);
    const { onConfirm, pop, action } = SetupReprompt(confirmMasterPassword);
    let active = true;

    const pending = onConfirm("", () => active);
    await Promise.resolve();
    active = false;
    resolveOpen();
    await pending;
    jest.runAllTimers();

    expect(execaMock).toHaveBeenCalledWith("open", ["-b", "com.raycast.macos"]);
    expect(pop).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
    jest.useRealTimers();
  });
});

describe("RepromptForm", () => {
  it("shows a failure toast when onConfirm rejects", async () => {
    const error = new Error("boom");
    const onConfirm = jest.fn().mockRejectedValue(error);
    const tree = RepromptForm({ description: "Copy password", onConfirm }) as unknown as {
      props: {
        actions: { props: { children: Array<{ props?: { title?: string; onAction?: () => Promise<void> } }> } };
      };
    };
    const confirmAction = tree.props.actions.props.children.find(
      (child) => child?.props?.title === "Confirm with Touch ID"
    );
    expect(confirmAction?.props?.onAction).toBeDefined();

    await confirmAction!.props!.onAction!();

    expect(captureExceptionMock).toHaveBeenCalled();
    expect(showFailureToastMock).toHaveBeenCalledWith(error, { title: "Confirmation failed" });
  });

  it("marks isActive false after unmount cleanup and suppresses rejection toast", async () => {
    let cleanup: (() => void) | undefined;
    jest.mocked(useEffect).mockImplementationOnce((fn) => {
      const result = fn();
      if (typeof result === "function") cleanup = result;
    });

    let rejectConfirm!: (error: Error) => void;
    let passedIsActive: (() => boolean) | undefined;
    const onConfirm = jest.fn((_password: string, isActive?: () => boolean) => {
      passedIsActive = isActive;
      return new Promise<void>((_resolve, reject) => {
        rejectConfirm = reject;
      });
    });

    const tree = RepromptForm({ description: "Copy password", onConfirm }) as unknown as {
      props: {
        actions: { props: { children: Array<{ props?: { title?: string; onAction?: () => Promise<void> } }> } };
      };
    };
    const confirmAction = tree.props.actions.props.children.find(
      (child) => child?.props?.title === "Confirm with Touch ID"
    );

    const pending = confirmAction!.props!.onAction!();
    expect(passedIsActive?.()).toBe(true);
    cleanup?.();
    expect(passedIsActive?.()).toBe(false);
    rejectConfirm(new Error("boom"));
    await pending;

    expect(captureExceptionMock).toHaveBeenCalled();
    expect(showFailureToastMock).not.toHaveBeenCalled();
  });
});
