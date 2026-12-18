import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  classifyCliError,
  createSpawnCommandRunner,
  extractBusyPid,
  hasConsentPrompt,
  resolveCliPath,
} from "../src/lib/cli-runner";
import { NordPassCliError } from "../src/lib/types";

describe("resolveCliPath", () => {
  it("returns customPath first when it exists and is executable", () => {
    const resolved = resolveCliPath({
      customPath: "~/custom/bin/np",
      homeDir: "/Users/tester",
      pathEnv: "/usr/bin:/opt/homebrew/bin",
      existsSync: (p) => p === "/Users/tester/custom/bin/np" || p === "/opt/homebrew/bin/np",
      accessSync: () => undefined,
    });

    expect(resolved).toBe("/Users/tester/custom/bin/np");
  });

  it("ignores non-executable customPath and falls back to ~/.local/bin/np", () => {
    const resolved = resolveCliPath({
      customPath: "/broken/np",
      homeDir: "/Users/tester",
      pathEnv: "/usr/bin",
      existsSync: (p) => p === "/broken/np" || p === "/Users/tester/.local/bin/np",
      accessSync: (p) => {
        if (p === "/broken/np") {
          throw new Error("EACCES");
        }
      },
    });

    expect(resolved).toBe("/Users/tester/.local/bin/np");
  });

  it("checks standard macOS paths before PATH entries", () => {
    const resolved = resolveCliPath({
      homeDir: "/Users/tester",
      pathEnv: "/custom/dir:/usr/bin",
      existsSync: (p) => p === "/opt/homebrew/bin/np" || p === "/custom/dir/np",
      accessSync: () => undefined,
    });

    expect(resolved).toBe("/opt/homebrew/bin/np");
  });

  it("falls back to PATH when standard locations are absent", () => {
    const resolved = resolveCliPath({
      homeDir: "/Users/tester",
      pathEnv: "/custom/dir:/usr/bin",
      existsSync: (p) => p === "/custom/dir/np",
      accessSync: () => undefined,
    });

    expect(resolved).toBe("/custom/dir/np");
  });

  it("returns null when np binary is not found anywhere", () => {
    const resolved = resolveCliPath({
      homeDir: "/Users/tester",
      pathEnv: "/usr/bin:/bin",
      existsSync: () => false,
      accessSync: () => undefined,
    });

    expect(resolved).toBeNull();
  });
});

describe("classifyCliError", () => {
  it("maps structured NOT_AUTHENTICATED JSON output", () => {
    const err = classifyCliError({
      exitCode: 1,
      stdout: JSON.stringify({
        error: {
          code: "NOT_AUTHENTICATED",
          message: "You are not signed in",
          hints: ["Run `np signin` to sign in first"],
        },
      }),
      stderr: "",
    });

    expect(err).toBeInstanceOf(NordPassCliError);
    expect(err.code).toBe("NOT_AUTHENTICATED");
    expect(err.message).toBe("You are not signed in");
    expect(err.hints).toEqual(["Run `np signin` to sign in first"]);
    expect(err.exitCode).toBe(1);
  });

  it("maps VAULT_LOCKED from structured code or unlock hint", () => {
    const byCode = classifyCliError({
      exitCode: 1,
      stdout: JSON.stringify({
        error: { code: "VAULT_LOCKED", message: "Vault is locked", hints: [] },
      }),
      stderr: "",
    });
    expect(byCode.code).toBe("VAULT_LOCKED");

    const byMessage = classifyCliError({
      exitCode: 1,
      stdout: "",
      stderr: "Your vault is locked. Run `np unlock` first.",
    });
    expect(byMessage.code).toBe("VAULT_LOCKED");
  });

  it("maps INVALID_PASSWORD from structured code or message", () => {
    const byCode = classifyCliError({
      exitCode: 1,
      stdout: JSON.stringify({
        error: { code: "INVALID_PASSWORD", message: "Incorrect master password" },
      }),
      stderr: "",
    });
    expect(byCode.code).toBe("INVALID_PASSWORD");

    const byText = classifyCliError({
      exitCode: 1,
      stdout: "",
      stderr: "Error: Wrong password provided",
    });
    expect(byText.code).toBe("INVALID_PASSWORD");
  });

  it("maps first-run telemetry consent prompt to CONSENT_REQUIRED", () => {
    expect(hasConsentPrompt("◆  Share usage data?\nWe'd like to collect usage data")).toBe(true);
    expect(hasConsentPrompt('{"authenticated":false}')).toBe(false);

    const err = classifyCliError({
      exitCode: 1,
      stdout: "◆  Share usage data?\nWe'd like to collect usage data",
      stderr: "",
    });

    expect(err.code).toBe("CONSENT_REQUIRED");
    expect(err.hints[0]).toContain("np consent");
  });

  it("parses structured JSON errors from stderr and handles malformed brace JSON", () => {
    const fromStderr = classifyCliError({
      exitCode: 1,
      stdout: "",
      stderr: JSON.stringify({ error: { code: "VAULT_LOCKED", message: "Locked" } }),
    });
    expect(fromStderr.code).toBe("VAULT_LOCKED");

    const malformed = classifyCliError({
      exitCode: 1,
      stdout: "{not valid json",
      stderr: "",
    });
    expect(malformed.code).toBe("COMMAND_FAILED");
  });

  it("detects CLI_BUSY with or without PID from waiting message", () => {
    expect(extractBusyPid("│\n▲  Waiting for another np command to finish (pid 65516)\n")).toBe("65516");
    expect(extractBusyPid("Waiting for another np command to finish")).toBe("");
    expect(extractBusyPid('{"authenticated":true}')).toBeNull();

    const err = classifyCliError({
      exitCode: 1,
      stdout: "",
      stderr: "│\n▲  Waiting for another np command to finish (pid 65516)\n",
    });

    expect(err.code).toBe("CLI_BUSY");
    expect(err.message).toContain("pid 65516");
  });

  it("maps ITEM_NOT_FOUND from structured JSON", () => {
    const err = classifyCliError({
      exitCode: 1,
      stdout: JSON.stringify({
        error: { code: "ITEM_NOT_FOUND", message: "Item not found" },
      }),
      stderr: "",
    });

    expect(err.code).toBe("ITEM_NOT_FOUND");
  });

  it("falls back to COMMAND_FAILED for unrecognized non-JSON errors", () => {
    const err = classifyCliError({
      exitCode: 2,
      stdout: "",
      stderr: "Unexpected network failure",
    });

    expect(err.code).toBe("COMMAND_FAILED");
    expect(err.message).toBe("Unexpected network failure");
    expect(err.exitCode).toBe(2);
  });
});

describe("createSpawnCommandRunner", () => {
  it("spawns without shell, passes args literally, and pipes stdinData", async () => {
    const runner = createSpawnCommandRunner(process.execPath);
    const script =
      'let data = ""; process.stdin.on("data", c => data += c); process.stdin.on("end", () => { console.log(JSON.stringify({ args: process.argv.slice(1), stdin: data })); });';

    const result = await runner({
      args: ["-e", script, "arg with $(echo no-shell) & spaces"],
      stdinData: "super-secret-value\n",
    });

    expect(result.exitCode).toBe(0);
    const parsed = JSON.parse(result.stdout) as { args: string[]; stdin: string };
    expect(parsed.args).toEqual(["arg with $(echo no-shell) & spaces"]);
    expect(parsed.stdin).toBe("super-secret-value\n");
  });

  it("captures non-zero exit codes and stderr without throwing", async () => {
    const runner = createSpawnCommandRunner(process.execPath);
    const result = await runner({
      args: ["-e", 'process.stderr.write("boom"); process.exit(3);'],
    });

    expect(result.exitCode).toBe(3);
    expect(result.stderr).toBe("boom");
  });

  it("throws CLI_NOT_FOUND when binary does not exist", async () => {
    const missing = path.join(os.tmpdir(), "definitely-missing-nordpass-cli-binary");
    const runner = createSpawnCommandRunner(missing);

    await expect(runner({ args: ["--version"] })).rejects.toMatchObject({
      code: "CLI_NOT_FOUND",
    });
  });

  it("throws TIMEOUT and terminates process when timeoutMs elapses", async () => {
    const runner = createSpawnCommandRunner(process.execPath);

    await expect(
      runner({
        args: ["-e", 'process.stderr.write("still syncing vault"); setTimeout(() => {}, 10000);'],
        timeoutMs: 150,
      }),
    ).rejects.toMatchObject({
      code: "TIMEOUT",
      message: expect.stringContaining("still syncing vault"),
      rawOutput: expect.stringContaining("still syncing vault"),
    });
  });

  it("fails fast with CLI_BUSY when another np process holds the lock past busyGraceMs", async () => {
    const runner = createSpawnCommandRunner(process.execPath);

    await expect(
      runner({
        args: [
          "-e",
          'process.stderr.write("▲  Waiting for another np command to finish (pid 99999)\\n"); setTimeout(() => {}, 10000);',
        ],
        timeoutMs: 5000,
        busyGraceMs: 100,
      }),
    ).rejects.toMatchObject({
      code: "CLI_BUSY",
      message: expect.stringContaining("pid 99999"),
    });
  });

  it("succeeds if the busy warning clears before busyGraceMs elapses", async () => {
    const runner = createSpawnCommandRunner(process.execPath);

    const result = await runner({
      args: [
        "-e",
        'process.stderr.write("▲  Waiting for another np command to finish (pid 99999)\\n"); setTimeout(() => { console.log("ok"); }, 50);',
      ],
      timeoutMs: 5000,
      busyGraceMs: 500,
    });

    expect(result.exitCode).toBe(0);
    expect(result.stdout.trim()).toBe("ok");
  });
});
