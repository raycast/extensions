import { execa } from "execa";
import { Bitwarden, compareVersions } from "~/api/bitwarden";
import { CACHE_KEYS } from "~/constants/general";
import { Cache } from "~/utils/cache";
import { BiometricTimeoutError, BiometricUnlockError, NotLoggedInError } from "~/utils/errors";

jest.mock("execa", () => ({
  execa: jest.fn(),
  ExecaChildProcess: Object,
  ExecaError: class extends Error {},
  ExecaReturnValue: Object,
}));

jest.mock("~/utils/platform", () => ({
  platform: "macos",
}));

const execaMock = execa as jest.Mock;

/**
 * The internals `unlockWithBiometrics` touches. Built via `Object.create` so the
 * constructor (and its CLI download logic) never runs in tests.
 */
type TestBitwarden = {
  env: Record<string, string | undefined>;
  cliPath: string;
  actionListeners: Map<string, Set<unknown>>;
  unlockWithBiometrics: Bitwarden["unlockWithBiometrics"];
  ensureBiometricsAvailable: Bitwarden["ensureBiometricsAvailable"];
};

function buildBitwarden(): TestBitwarden {
  const instance = Object.create(Bitwarden.prototype) as TestBitwarden;
  instance.env = {};
  instance.cliPath = "/usr/local/bin/bw";
  instance.actionListeners = new Map();
  return instance;
}

beforeEach(() => {
  execaMock.mockReset();
  Cache.clear();
  Cache.set(CACHE_KEYS.CLI_VERSION, "2026.11.1");
});

describe("compareVersions", () => {
  it("orders by year, then minor, then patch", () => {
    expect(compareVersions("2026.11.1", "2026.4.2")).toBeGreaterThan(0);
    expect(compareVersions("2026.11.1", "2026.11.1")).toBe(0);
    expect(compareVersions("2026.4.2", "2026.11.1")).toBeLessThan(0);
    expect(compareVersions("2027.0.0", "2026.12.31")).toBeGreaterThan(0);
  });

  it("handles missing and v-prefixed parts", () => {
    expect(compareVersions("v2026.11.1", "2026.11")).toBeGreaterThan(0);
    expect(compareVersions("2026.11", "2026.11.0")).toBe(0);
  });
});

describe("unlockWithBiometrics", () => {
  it("runs `bw unlock --raw` without a password and returns the session token", async () => {
    execaMock.mockImplementation((command: string, args: string[]) => {
      if (command === "pgrep") return { stdout: "12345" };
      if (args[0] === "--version") return { stdout: "2026.11.1" };
      if (args[0] === "status") return { stdout: "{}" };
      if (args[0] === "unlock") return { stdout: "SESSION_TOKEN", stderr: "" };
      throw new Error(`unexpected command: ${command} ${args.join(" ")}`);
    });

    const bitwarden = buildBitwarden();
    const { error, result } = await bitwarden.unlockWithBiometrics();

    expect(error).toBeUndefined();
    expect(result).toBe("SESSION_TOKEN");

    const unlockCall = execaMock.mock.calls.find(([, args]) => (args as string[])[0] === "unlock");
    expect(unlockCall?.[1]).toEqual(["unlock", "--raw"]);
    // The newline lets the CLI's fallback password prompt resolve instantly on cancel
    // instead of hanging until the timeout.
    expect(unlockCall?.[2]).toMatchObject({ timeout: expect.any(Number), input: "\n" });
    const unlockEnv = (unlockCall?.[2] as { env: Record<string, string | undefined> }).env;
    expect(unlockEnv.BW_PASSWORD).toBeUndefined();

    // the session token is stored for subsequent commands
    expect(bitwarden.env.BW_SESSION).toBe("SESSION_TOKEN");
  });

  it("fails with a displayable error when the desktop app is not running", async () => {
    execaMock.mockImplementation((command: string, args: string[]) => {
      if (command === "pgrep") throw new Error("no matching processes");
      if (args[0] === "--version") return { stdout: "2026.11.1" };
      throw new Error(`unexpected command: ${command} ${args.join(" ")}`);
    });

    const bitwarden = buildBitwarden();
    const { error } = await bitwarden.unlockWithBiometrics();

    expect(error).toBeInstanceOf(Error);
    expect(error?.message).toContain("desktop app must be running");
    // never attempted to unlock
    expect(execaMock.mock.calls.some(([, args]) => (args as string[])[0] === "unlock")).toBe(false);
  });

  it("fails with a displayable error when the CLI is too old for biometrics", async () => {
    Cache.set(CACHE_KEYS.CLI_VERSION, "2026.4.2");

    const bitwarden = buildBitwarden();
    const { error } = await bitwarden.unlockWithBiometrics();

    expect(error).toBeInstanceOf(Error);
    expect(error?.message).toContain("2026.11.1");
    expect(execaMock.mock.calls.some(([, args]) => (args as string[])[0] === "unlock")).toBe(false);
  });

  it("maps the CLI's master-password fallback to a biometric unlock error", async () => {
    execaMock.mockImplementation((command: string, args: string[]) => {
      if (command === "pgrep") return { stdout: "12345" };
      if (args[0] === "--version") return { stdout: "2026.11.1" };
      if (args[0] === "unlock") {
        const fallbackError = new Error("Master password is required") as Error & { stderr: string };
        fallbackError.stderr = "Master password: ";
        throw fallbackError;
      }
      throw new Error(`unexpected command: ${command} ${args.join(" ")}`);
    });

    const bitwarden = buildBitwarden();
    const { error } = await bitwarden.unlockWithBiometrics();

    expect(error).toBeInstanceOf(BiometricUnlockError);
    expect(error?.message).toContain("Touch ID did not complete");
  });

  it("maps an execa timeout to a biometric timeout error", async () => {
    execaMock.mockImplementation((command: string, args: string[]) => {
      if (command === "pgrep") return { stdout: "12345" };
      if (args[0] === "--version") return { stdout: "2026.11.1" };
      if (args[0] === "unlock") {
        const timeoutError = new Error("Command timed out after 15000 ms") as Error & { timedOut?: boolean };
        timeoutError.timedOut = true;
        throw timeoutError;
      }
      throw new Error(`unexpected command: ${command} ${args.join(" ")}`);
    });

    const bitwarden = buildBitwarden();
    const { error } = await bitwarden.unlockWithBiometrics();

    expect(error).toBeInstanceOf(BiometricTimeoutError);
    expect(error).toBeInstanceOf(BiometricUnlockError);
    expect(error?.message).toContain("timed out");
  });

  it("reports NotLoggedInError when the CLI says the user is not logged in", async () => {
    execaMock.mockImplementation((command: string, args: string[]) => {
      if (command === "pgrep") return { stdout: "12345" };
      if (args[0] === "unlock") {
        const notLoggedInError = new Error("Command failed") as Error & { stderr: string };
        notLoggedInError.stderr = "You are not logged in.";
        throw notLoggedInError;
      }
      throw new Error(`unexpected command: ${command} ${args.join(" ")}`);
    });

    const bitwarden = buildBitwarden();
    const { error } = await bitwarden.unlockWithBiometrics();

    expect(error).toBeInstanceOf(NotLoggedInError);
  });

  it("does not commit session token or notify unlock listeners when shouldCommit returns false", async () => {
    let shouldCommit = true;
    const onUnlock = jest.fn();
    execaMock.mockImplementation((command: string, args: string[]) => {
      if (command === "pgrep") return { stdout: "12345" };
      if (args[0] === "unlock") {
        shouldCommit = false;
        return { stdout: "LATE_SESSION_TOKEN", stderr: "" };
      }
      throw new Error(`unexpected command: ${command} ${args.join(" ")}`);
    });

    const bitwarden = buildBitwarden();
    bitwarden.actionListeners.set("unlock", new Set([onUnlock]));
    const { error, result } = await bitwarden.unlockWithBiometrics({ shouldCommit: () => shouldCommit });

    expect(result).toBeUndefined();
    expect(error).toBeInstanceOf(Error);
    expect(bitwarden.env.BW_SESSION).toBeUndefined();
    expect(onUnlock).not.toHaveBeenCalled();
  });

  it("advances the unlock listener in the same turn as adopting BW_SESSION (after saveLastVaultStatus)", async () => {
    const events: string[] = [];
    const onUnlock = jest.fn(() => {
      events.push("listener-entered");
    });
    execaMock.mockImplementation((command: string, args: string[]) => {
      if (command === "pgrep") return { stdout: "12345" };
      if (args[0] === "unlock") return { stdout: "ROTATED_TOKEN", stderr: "" };
      throw new Error(`unexpected command: ${command} ${args.join(" ")}`);
    });

    const bitwarden = buildBitwarden();
    const origSetSessionToken = Bitwarden.prototype.setSessionToken.bind(bitwarden);
    (bitwarden as unknown as { setSessionToken: (t: string) => void }).setSessionToken = (t: string) => {
      events.push("setSessionToken");
      origSetSessionToken(t);
    };
    const origSave = Bitwarden.prototype.saveLastVaultStatus.bind(bitwarden);
    (bitwarden as unknown as { saveLastVaultStatus: typeof origSave }).saveLastVaultStatus = async (...args) => {
      events.push("saveLastVaultStatus-start");
      await Promise.resolve();
      events.push("saveLastVaultStatus-end");
      return origSave(...args);
    };
    bitwarden.actionListeners.set("unlock", new Set([onUnlock]));

    const { error, result } = await bitwarden.unlockWithBiometrics({
      canCommit: () => Promise.resolve(true),
      shouldCommit: () => true,
    });

    expect(error).toBeUndefined();
    expect(result).toBe("ROTATED_TOKEN");
    expect(events).toEqual([
      "saveLastVaultStatus-start",
      "saveLastVaultStatus-end",
      "setSessionToken",
      "listener-entered",
    ]);
  });
});

describe("ensureBiometricsAvailable", () => {
  it("resolves when the CLI is new enough and the desktop app is running", async () => {
    execaMock.mockImplementation((command: string) => {
      if (command === "pgrep") return { stdout: "12345" };
      throw new Error(`unexpected command: ${command}`);
    });

    const bitwarden = buildBitwarden();
    const { error } = await bitwarden.ensureBiometricsAvailable();

    expect(error).toBeUndefined();
  });

  it("returns the displayable error when the desktop app is not running", async () => {
    execaMock.mockImplementation((command: string) => {
      if (command === "pgrep") throw new Error("no matching processes");
      throw new Error(`unexpected command: ${command}`);
    });

    const bitwarden = buildBitwarden();
    const { error } = await bitwarden.ensureBiometricsAvailable();

    expect(error).toBeInstanceOf(Error);
    expect(error?.message).toContain("desktop app must be running");
  });
});
