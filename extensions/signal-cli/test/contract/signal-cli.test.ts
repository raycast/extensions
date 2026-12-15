// Contract test against a real signal-cli: every subcommand, flag and JSON-RPC method the extension
// uses must still exist. Needs SIGNAL_CLI (path to the binary). It only ever runs signal-cli with
// --config pointing at an empty temp folder, so it never touches a real account.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { after, test } from "node:test";
import { signalCliVersion } from "../../src/signal/setup.ts";

const BIN = process.env.SIGNAL_CLI;
if (process.env.CONTRACT_REQUIRED && !process.env.SIGNAL_CLI) throw new Error("SIGNAL_CLI is not set");
const skip = BIN ? false : "set SIGNAL_CLI to a signal-cli binary";
const config = mkdtempSync(join(tmpdir(), "signal-cli-contract-"));
after(() => rmSync(config, { recursive: true, force: true }));
const env = { ...process.env, LANG: "C", LC_ALL: "C" }; // signal-cli localises its help text

function run(args: string[]): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    execFile(BIN!, ["--config", config, ...args], { env, timeout: 60_000 }, (err, stdout, stderr) => {
      resolve({ code: err ? ((err as { code?: number }).code ?? 1) : 0, out: stdout + stderr });
    });
  });
}

/** Flags the extension passes, per subcommand (see src/signal/cli.ts, service.ts and setup.ts). */
const FLAGS: Record<string, string[]> = {
  receive: ["-t", "--ignore-stories", "--ignore-avatars", "--ignore-stickers", "--ignore-attachments"],
  jsonRpc: ["--receive-mode"],
  link: ["-n"],
  listAccounts: [],
  unregister: [],
  deleteLocalAccountData: ["--ignore-registered"],
};

/** JSON-RPC methods the extension calls. */
const METHODS = [
  "send",
  "sendReaction",
  "sendReceipt",
  "listContacts",
  "listGroups",
  "sendSyncRequest",
  "listDevices",
  "updateAccount",
];

test("--version prints a parseable version", { skip }, async () => {
  assert.match(await signalCliVersion(BIN!), /^\d+\.\d+\.\d+/);
});

test("the global options -o, -a and --config exist", { skip }, async () => {
  const { out } = await run(["--help"]);
  for (const flag of ["-o", "-a", "--config"]) assert.ok(out.includes(flag), `signal-cli --help lacks ${flag}`);
});

for (const [command, flags] of Object.entries(FLAGS)) {
  test(`${command} exists with ${flags.join(" ") || "no extra flags"}`, { skip }, async () => {
    const { out } = await run([command, "--help"]);
    assert.ok(!/invalid choice/i.test(out), `signal-cli has no ${command} command:\n${out}`);
    for (const flag of flags) {
      assert.ok(new RegExp(`(^|\\s|,)${flag}(\\s|,|$)`, "m").test(out), `${command} --help lacks ${flag}:\n${out}`);
    }
  });
}

test("listAccounts prints nothing for an empty config", { skip }, async () => {
  const { code, out } = await run(["listAccounts"]);
  assert.equal(code, 0);
  assert.doesNotMatch(out, /^Number:/m);
});

test("every JSON-RPC method we call is implemented", { skip }, async () => {
  // Without an account, known methods answer -32602 ("Specified account does not exist") and
  // unknown ones -32601 ("Method not implemented"); "noSuchMethod" checks the test itself.
  const names = [...METHODS, "noSuchMethod"];
  const child = spawn(BIN!, ["--config", config, "jsonRpc", "--receive-mode=manual"], {
    env,
    stdio: ["pipe", "pipe", "ignore"],
  });
  const codes = new Map<number, number>();
  const done = new Promise<void>((resolve) => {
    createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        const msg = JSON.parse(line) as { id?: number; error?: { code: number } };
        if (typeof msg.id === "number") codes.set(msg.id, msg.error?.code ?? 0);
      } catch {
        return;
      }
      if (codes.size === names.length) {
        child.stdin.end();
        resolve();
      }
    });
  });
  names.forEach((method, i) =>
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: i + 1, method, params: { account: "+4900000000" } }) + "\n"),
  );
  const timeout = setTimeout(() => child.kill("SIGKILL"), 60_000);
  await done;
  clearTimeout(timeout);
  assert.equal(codes.get(names.length), -32601, "control: an unknown method should answer -32601");
  const missing = METHODS.filter((_, i) => codes.get(i + 1) === -32601);
  assert.deepEqual(missing, [], `signal-cli no longer implements: ${missing.join(", ")}`);
});
