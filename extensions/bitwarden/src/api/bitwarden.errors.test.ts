import { getPreferenceValues } from "@raycast/api";
import { execa } from "execa";
import { Bitwarden } from "~/api/bitwarden";
import { CLILaunchError } from "~/utils/errors";

jest.mock("execa", () => ({ execa: jest.fn() }));

const DYLD_STDERR = "dyld[75933]: Library not loaded: /opt/homebrew/opt/ada-url/lib/libada.3.dylib";

describe("Bitwarden CLI that cannot start", () => {
  beforeEach(() => {
    jest.mocked(getPreferenceValues).mockReturnValue({
      cliPath: process.execPath, // any executable file, so that nothing gets downloaded
      clientId: "id",
      clientSecret: "secret",
    });
    jest
      .mocked(execa)
      .mockRejectedValue(
        Object.assign(new Error(`Command was killed with SIGABRT: bw status\n${DYLD_STDERR}`), { stderr: DYLD_STDERR })
      );
  });

  it("returns a readable error and keeps the loader output", async () => {
    const bitwarden = await new Bitwarden().initialize();

    const { error } = await bitwarden.status();

    expect(error).toBeInstanceOf(CLILaunchError);
    expect(error?.message).toContain("Bitwarden CLI Path");
    expect((error as CLILaunchError).stderr).toBe(DYLD_STDERR);
  });

  it("does not throw while locking the vault on startup", async () => {
    const bitwarden = await new Bitwarden().initialize();

    const { error } = await bitwarden.lock({ immediate: true, checkVaultStatus: true });

    expect(error).toBeInstanceOf(CLILaunchError);
  });
});
