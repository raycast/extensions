import { LaunchType, launchCommand } from "@raycast/api";
import openBitwarden, { confirmation } from "./open-bitwarden";

beforeEach(() => jest.clearAllMocks());

it.each(["search", "authenticator", "create-login"] as const)(
  "confirms before opening %s without passing chat data",
  async (action) => {
    const input = { action, extra: "private text" };
    expect(await confirmation(input)).toHaveProperty("message");
    expect(launchCommand).not.toHaveBeenCalled();
    await openBitwarden(input);
    expect(launchCommand).toHaveBeenCalledWith({ name: action, type: LaunchType.UserInitiated });
  }
);

it.each([
  ["password", 32],
  ["passphrase", 6],
] as const)("passes only the requested %s size", async (action, length) => {
  await openBitwarden({ action, length });
  expect(launchCommand).toHaveBeenCalledWith({
    name: "generate-password",
    type: LaunchType.UserInitiated,
    context: { generator: action, size: length },
  });
});

it.each([0, 15, 129, 24.5, NaN])("rejects invalid password length %s", async (length) => {
  await expect(openBitwarden({ action: "password", length })).rejects.toThrow();
  expect(launchCommand).not.toHaveBeenCalled();
});

it("does not forward arbitrary commands or errors to chat", async () => {
  // @ts-expect-error An invalid tool input at runtime.
  await expect(openBitwarden({ action: "logout-vault" })).rejects.toThrow();
  expect(launchCommand).not.toHaveBeenCalled();
  jest.mocked(launchCommand).mockRejectedValueOnce(new Error("private detail"));
  expect(await openBitwarden({ action: "search" })).not.toContain("private detail");
});

it.each([
  ["password", 24],
  ["passphrase", 6],
] as const)("defaults to a local %s without requesting secrets", async (action, size) => {
  await openBitwarden({ action });
  expect(launchCommand).toHaveBeenCalledWith(expect.objectContaining({ context: { generator: action, size } }));
});

it.each([4, 21])("rejects invalid word count %s", async (length) => {
  await expect(openBitwarden({ action: "passphrase", length })).rejects.toThrow();
  expect(launchCommand).not.toHaveBeenCalled();
});
