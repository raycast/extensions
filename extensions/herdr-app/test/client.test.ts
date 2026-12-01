import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { commandEnvironment, HerdrClient, resolveBinary } from "../src/lib/client";
import { outputMarkdown, parseSnapshot, terminalAddress, terminalRows } from "../src/lib/model";

const snapshot = {
  spaces: [
    {
      id: "s1",
      name: "Project",
      folder: "/tmp/project",
      machine: null,
      active: true,
      tabs: [
        {
          id: "tab1",
          name: "Review",
          active: true,
          terminals: [{ terminal: "t1", pane: "p1", app: "codex", status: "working", sub_agents: [] }],
        },
      ],
    },
  ],
};

async function withCli(
  fn: (
    client: HerdrClient,
    calls: () => Promise<{ args: string[]; session: string; inheritedSocket?: string }[]>,
  ) => Promise<void>,
  response: { stdout?: unknown; stderr?: unknown; code?: number } = {},
) {
  const dir = await mkdtemp(join(tmpdir(), "herdr-raycast-test-"));
  const bin = join(dir, "cli with spaces");
  const log = join(dir, "calls.jsonl");
  await writeFile(
    bin,
    `#!${process.execPath}\nconst fs = require('node:fs');\nconst args = process.argv.slice(2);\nfs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({args,session:process.env.HC_SESSION,inheritedSocket:process.env.HC_TERMINAL_SOCKET})+'\\n');\nconst response = ${JSON.stringify(response)};\nif (response.stderr) process.stderr.write(JSON.stringify(response.stderr));\nif (response.stdout !== undefined) process.stdout.write(typeof response.stdout === 'string' ? response.stdout : JSON.stringify(response.stdout));\nelse if (args[0] === 'ls') process.stdout.write(${JSON.stringify(JSON.stringify(snapshot))});\nelse if (args[0] === 'read') process.stdout.write('screen text');\nelse process.stdout.write('{}');\nprocess.exitCode = response.code || 0;\n`,
    { mode: 0o755 },
  );
  try {
    await fn(new HerdrClient({ appPath: bin, corePath: bin }), async () =>
      (await readFile(log, "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line)),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("App ls response is parsed, preserving pane targets", async () => {
  await withCli(async (client) => {
    const data = await client.snapshot();
    assert.equal(terminalRows(data)[0].pane, "p1");
    assert.equal(terminalRows(data)[0].address, "t1");
  });
});

test("remote terminal IDs remain scoped and already qualified addresses are preserved", () => {
  assert.equal(terminalAddress("t1", "vps"), "vps/t1");
  assert.equal(terminalAddress("vps/t1", "vps"), "vps/t1");
  assert.equal(terminalAddress("t1", null), "t1");
  const data = structuredClone(snapshot);
  const remote = { ...structuredClone(snapshot.spaces[0]), id: "s2", machine: "vps" };
  assert.deepEqual(
    terminalRows({ spaces: [...data.spaces, remote] }).map((row) => row.address),
    ["t1", "vps/t1"],
  );
});

test("focus uses the exact UI pane, then raises the native app", async () => {
  await withCli(async (client, calls) => {
    await client.focus(terminalRows(snapshot)[0]);
    assert.deepEqual(
      (await calls()).map((call) => call.args),
      [["do", "pane.focus", '{"pane":"p1"}'], []],
    );
  });
});

test("App child-address lists are accepted and focused by terminal rather than the parent's pane", async () => {
  const data = parseSnapshot(
    JSON.stringify({
      spaces: [
        {
          ...snapshot.spaces[0],
          machine: "vps",
          tabs: [
            {
              ...snapshot.spaces[0].tabs[0],
              terminals: [{ ...snapshot.spaces[0].tabs[0].terminals[0], sub_agents: ["t2"] }],
            },
          ],
        },
      ],
    }),
  );
  const child = terminalRows(data)[1];
  assert.equal(child.address, "vps/t2");
  assert.equal(child.pane, undefined);
  await withCli(async (client, calls) => {
    await client.focus(child);
    assert.deepEqual((await calls())[0].args, ["do", "agent.focus", '{"terminal":"vps/t2"}']);
  });
});

test("JSON command arguments and message text pass through without shell interpretation", async () => {
  await withCli(async (client, calls) => {
    const message = '--force $(touch /tmp/should-never-exist) `id`\n"quoted"; echo hi';
    const args = { name: 'a "quoted" name', folder: "/tmp/folder with spaces", focus: false };
    await client.action("space.new", args);
    await client.send("vps/t1", message);
    const recorded = await calls();
    assert.deepEqual(recorded[0].args, ["do", "space.new", JSON.stringify(args)]);
    assert.deepEqual(recorded[1].args, ["send", "--json", "--", "vps/t1", message]);
    assert.equal(recorded[1].session, "default");
    assert.equal(recorded[1].inheritedSocket, undefined);
  });
});

test("reads request only the visible screen and preserve terminal text verbatim", async () => {
  await withCli(async (client, calls) => {
    assert.equal(await client.read("vps/t1"), "screen text");
    assert.deepEqual((await calls())[0].args, ["read", "--lines", "0", "--", "vps/t1"]);
  });
  await withCli(async (client) => assert.equal(await client.read("t1"), '{"error":"this is terminal output"}'), {
    stdout: '{"error":"this is terminal output"}',
  });
});

test("blocked/missing CLI errors propagate, successful-exit app errors also fail", async () => {
  await withCli(async (client) => assert.rejects(client.send("t1", "hello"), /waiting at a dialog/), {
    stderr: { error: { kind: "blocked", message: "waiting at a dialog" } },
    code: 9,
  });
  await withCli(async (client) => assert.rejects(client.action("space.select", { id: "gone" }), /space missing/), {
    stdout: { error: "space missing" },
  });
});

test("blank messages and malformed snapshots are rejected", async () => {
  await assert.rejects(new HerdrClient().send("t1", "  "), /Enter a message/);
  assert.throws(() => parseSnapshot('{"workspaces":[]}'), /invalid space list/);
  assert.throws(
    () => parseSnapshot('{"spaces":[{"id":"s1","tabs":[{"id":"tab1","terminals":[{}]}]}]}'),
    /terminal address/,
  );
  assert.deepEqual(parseSnapshot('{"spaces":[]}'), { spaces: [] });
});

test("explicit invalid binaries do not silently fall back to another installation", async () => {
  await assert.rejects(resolveBinary("herdr-app", "/does/not/exist"), /configured herdr-app/);
});

test("core and app selection never inherit another pane's socket", () => {
  const env = commandEnvironment({ coreSession: "review", appHome: "~/app-test" });
  assert.equal(env.HC_SESSION, "review");
  assert.equal(env.HC_SOCKET, undefined);
  assert.equal(env.HC_TERMINAL_ID, undefined);
  assert.ok(env.HERDR_APP_HOME?.endsWith("/app-test"));
});

test("terminal backticks stay inside the Markdown code fence", () => {
  assert.equal(outputMarkdown("```\n# output"), "````text\n```\n# output\n````");
});
