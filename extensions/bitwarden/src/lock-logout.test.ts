import { confirmAlert, getPreferenceValues, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { execa } from "execa";
import { cleanupPostLock, cleanupPostLogout } from "~/context/session";
import { SessionStorage } from "~/context/session/utils";
import lockVaultCommand from "~/lock-vault";
import logoutVaultCommand from "~/logout-vault";

jest.mock("@raycast/utils", () => ({ showFailureToast: jest.fn() }));
jest.mock("execa", () => ({ execa: jest.fn() }));
jest.mock("~/context/session", () => ({ cleanupPostLock: jest.fn(), cleanupPostLogout: jest.fn() }));

const mockCliFailure = (stderr: string) =>
  jest.mocked(execa).mockRejectedValue(Object.assign(new Error(`Command failed: bw\n${stderr}`), { stderr }));

const mockCliLaunchFailure = () => mockCliFailure("dyld[1]: Library not loaded: /opt/homebrew/lib/libada.3.dylib");

describe("lock and logout commands", () => {
  const toast = { show: jest.fn(), hide: jest.fn() } as unknown as Toast;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getPreferenceValues).mockReturnValue({
      cliPath: process.execPath, // any executable file, so that nothing gets downloaded
      clientId: "id",
      clientSecret: "secret",
    });
    jest.mocked(showToast).mockResolvedValue(toast);
    jest.mocked(confirmAlert).mockResolvedValue(true);
    jest.spyOn(SessionStorage, "getSavedSession").mockResolvedValue(["token", "hash", undefined, undefined]);
  });

  it("does not report a locked vault when the CLI can't start", async () => {
    mockCliLaunchFailure();

    await lockVaultCommand();

    expect(toast.style).toBe(Toast.Style.Failure);
    expect(toast.title).toBe("Failed to lock vault");
    expect(toast.message).toContain("Bitwarden CLI can't start");
  });

  it("still clears the session when locking while logged out", async () => {
    mockCliFailure("You are not logged in.");

    await lockVaultCommand();

    expect(cleanupPostLock).toHaveBeenCalled();
    expect(toast.style).toBe(Toast.Style.Success);
  });

  it("clears the session but does not report a logout when the CLI can't start", async () => {
    mockCliLaunchFailure();

    await logoutVaultCommand();

    expect(cleanupPostLogout).toHaveBeenCalled();
    expect(showFailureToast).toHaveBeenCalledWith(expect.anything(), {
      title: "Failed to logout from vault",
      message: expect.stringContaining("Bitwarden CLI can't start"),
    });
    expect(showToast).not.toHaveBeenCalledWith(Toast.Style.Success, expect.anything());
  });
});
