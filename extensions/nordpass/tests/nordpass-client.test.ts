import { describe, expect, it } from "vitest";
import { NordPassClient } from "../src/lib/nordpass-client";
import type { CommandExecutionRequest, CommandExecutionResult, CommandRunner } from "../src/lib/types";

function createFakeRunner(responses: CommandExecutionResult[]) {
  const calls: CommandExecutionRequest[] = [];
  let index = 0;
  const runner: CommandRunner = async (req) => {
    calls.push(req);
    const res = responses[index++];
    if (!res) {
      throw new Error(`Unexpected call #${index}: ${JSON.stringify(req)}`);
    }
    return res;
  };
  return { runner, calls };
}

describe("NordPassClient", () => {
  it("prepends --account when configured", async () => {
    const { runner, calls } = createFakeRunner([
      {
        exitCode: 0,
        stdout: JSON.stringify({
          authenticated: true,
          sessionValid: true,
          email: "work@example.com",
          vaultUnlocked: false,
          environment: "production",
        }),
        stderr: "",
      },
    ]);

    const client = new NordPassClient({ runner, account: "work@example.com" });
    const status = await client.whoami();

    expect(status.email).toBe("work@example.com");
    expect(calls[0].args).toEqual(["--account", "work@example.com", "whoami", "--format", "json"]);
  });

  it("unlocks strictly via --password-stdin with extended timeout and never puts password in args", async () => {
    const { runner, calls } = createFakeRunner([{ exitCode: 0, stdout: "{}", stderr: "" }]);
    const client = new NordPassClient({ runner });

    await client.unlock("my-super-secret-master-pw");

    expect(calls[0].args).toEqual(["unlock", "--password-stdin", "--format", "json"]);
    expect(calls[0].args.join(" ")).not.toContain("my-super-secret-master-pw");
    expect(calls[0].stdinData).toBe("my-super-secret-master-pw\n");
    expect(calls[0].timeoutMs).toBe(45000);
  });

  it("rejects empty master password before spawning CLI", async () => {
    const { runner, calls } = createFakeRunner([]);
    const client = new NordPassClient({ runner });

    await expect(client.unlock("")).rejects.toMatchObject({ code: "INVALID_PASSWORD" });
    expect(calls).toHaveLength(0);
  });

  it("passes --id-only when fetching item details", async () => {
    const { runner, calls } = createFakeRunner([
      {
        exitCode: 0,
        stdout: JSON.stringify({ id: "abc-123", title: "GitHub", type: "password", password: "pw" }),
        stderr: "",
      },
    ]);
    const client = new NordPassClient({ runner });

    const item = await client.getItem("abc-123");

    expect(item.id).toBe("abc-123");
    expect(calls[0].args).toEqual(["item", "get", "abc-123", "--id-only", "--format", "json"]);
  });

  it("passes optional filters to listItems", async () => {
    const { runner, calls } = createFakeRunner([{ exitCode: 0, stdout: "[]", stderr: "" }]);
    const client = new NordPassClient({ runner });

    await client.listItems({ type: "password", folder: "Work", search: "git", limit: 20 });

    expect(calls[0].args).toEqual([
      "item",
      "list",
      "--type",
      "password",
      "--folder",
      "Work",
      "--search",
      "git",
      "--limit",
      "20",
      "--format",
      "json",
    ]);
  });

  it("runs lock and sync (with extended timeout)", async () => {
    const { runner, calls } = createFakeRunner([
      { exitCode: 0, stdout: "{}", stderr: "" },
      { exitCode: 0, stdout: "", stderr: "" },
    ]);
    const client = new NordPassClient({ runner });

    await client.lock();
    await client.sync();

    expect(calls[0].args).toEqual(["lock", "--format", "json"]);
    expect(calls[1].args).toEqual(["sync"]);
    expect(calls[1].timeoutMs).toBe(30000);
  });

  it("throws classified NordPassCliError on non-zero exit code", async () => {
    const { runner } = createFakeRunner([
      {
        exitCode: 1,
        stdout: JSON.stringify({
          error: { code: "NOT_AUTHENTICATED", message: "You are not signed in", hints: ["Run `np signin`"] },
        }),
        stderr: "",
      },
    ]);
    const client = new NordPassClient({ runner });

    await expect(client.listItems()).rejects.toMatchObject({ code: "NOT_AUTHENTICATED" });
  });

  it("throws CONSENT_REQUIRED even if np exits with code 0 after printing consent prompt", async () => {
    const { runner } = createFakeRunner([
      {
        exitCode: 0,
        stdout: "┌  Help us improve NordPass CLI\n◆  Share usage data?\nWe'd like to collect usage data",
        stderr: "",
      },
    ]);
    const client = new NordPassClient({ runner });

    await expect(client.lock()).rejects.toMatchObject({ code: "CONSENT_REQUIRED" });
  });

  it("serializes generatePassword and generatePassphrase flags accurately", async () => {
    const { runner, calls } = createFakeRunner([
      { exitCode: 0, stdout: JSON.stringify([{ password: "p1" }, { password: "p2" }]), stderr: "" },
      { exitCode: 0, stdout: JSON.stringify([{ passphrase: "a-b-c" }]), stderr: "" },
    ]);
    const client = new NordPassClient({ runner });

    const passwords = await client.generatePassword({
      length: 24,
      uppercase: true,
      digits: true,
      symbols: true,
      noAmbiguous: true,
      count: 2,
    });
    const passphrases = await client.generatePassphrase({
      words: 5,
      separator: "underscore",
      capitalize: true,
      includeDigit: true,
      count: 1,
    });

    expect(passwords).toEqual(["p1", "p2"]);
    expect(passphrases).toEqual(["a-b-c"]);
    expect(calls[0].args).toEqual([
      "generate",
      "password",
      "--length",
      "24",
      "--uppercase",
      "--digits",
      "--symbols",
      "--no-ambiguous",
      "--count",
      "2",
      "--format",
      "json",
    ]);
    expect(calls[1].args).toEqual([
      "generate",
      "passphrase",
      "--words",
      "5",
      "--separator",
      "underscore",
      "--capitalize",
      "--include-digit",
      "--count",
      "1",
      "--format",
      "json",
    ]);
  });
});
