import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  findRevive,
  parseReviveEntries,
  ReviveClient,
  reviveControls,
  reviveState,
  reviveTitle,
  type ReviveEntry,
} from "../src/lib/revive";

const interrupted: ReviveEntry = {
  address: "t7n",
  where: "Project / Review",
  title: "codex",
  live: null,
  state: "interrupted",
  rec: {
    agent: "codex",
    session: "session-123",
    cwd: "/tmp/project with spaces",
    flags: ["--model", "gpt-6"],
    needs: [],
    auto: true,
  },
};
const unrecorded: ReviveEntry = {
  ...interrupted,
  state: "running",
  live: "codex",
  unrecorded: true,
  rememberable: true,
};

interface Call {
  args: string[];
  core: string;
  session: string;
  home: string;
  terminal?: string;
  socket?: string;
}

interface Payload {
  entries?: ReviveEntry[];
  failure?: string;
  output?: string;
}

async function fixture(
  fn: (f: {
    home: string;
    path: string;
    core: string;
    client: ReviveClient;
    payload: (value: Payload) => Promise<void>;
    calls: () => Promise<Call[]>;
  }) => Promise<void>,
) {
  const home = await mkdtemp(join(tmpdir(), "herdr-revive-raycast "));
  const dir = join(home, "mods", "revive-custom");
  const path = join(dir, "revive.mjs");
  const core = join(home, "hc with spaces");
  const state = join(home, "state.json");
  const log = join(home, "calls.jsonl");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "mod.json"), JSON.stringify({ title: "Revive", version: "0.14.2" }));
  await writeFile(core, `#!${process.execPath}\nprocess.exit(0);\n`, { mode: 0o755 });
  await writeFile(state, JSON.stringify({ entries: [interrupted] }));
  await writeFile(
    path,
    `import fs from 'node:fs';
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({args,core:process.env.REVIVE_HC,session:process.env.HC_SESSION,home:process.env.HERDR_APP_HOME,terminal:process.env.HC_TERMINAL_ID,socket:process.env.HC_TERMINAL_SOCKET})+'\\n');
const payload = JSON.parse(fs.readFileSync(${JSON.stringify(state)}, 'utf8'));
if (args[0] === 'list') process.stdout.write(payload.output ?? JSON.stringify({entries:payload.entries || []}));
else if (payload.failure) { process.stderr.write(payload.failure); process.exitCode=1; }
`,
  );
  try {
    await fn({
      home,
      path,
      core,
      client: new ReviveClient({
        appHome: home,
        corePath: core,
        nodePath: process.execPath,
        coreSession: "test-session",
      }),
      payload: async (value) => {
        await writeFile(state, JSON.stringify(value));
      },
      calls: async () => {
        try {
          return (await readFile(log, "utf8"))
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line));
        } catch {
          return [];
        }
      },
    });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

test("finds the installed Revive by manifest title even after its folder is renamed", async () => {
  await fixture(async ({ home, path }) => {
    assert.deepEqual(await findRevive({ appHome: home }), { path, version: "0.14.2" });
    await mkdir(join(home, "mods", "unrelated"));
    await writeFile(join(home, "mods", "unrelated", "mod.json"), '{"title":"Another mod"}');
    assert.equal((await findRevive({ appHome: home })).path, path);
  });
});

test("missing, ambiguous and explicit invalid installations produce actionable errors", async () => {
  await fixture(async ({ home, path }) => {
    await assert.rejects(findRevive({ appHome: join(home, "missing") }), /not installed/);
    const second = join(home, "mods", "revive-second");
    await mkdir(second);
    await writeFile(join(second, "mod.json"), '{"title":"Revive"}');
    await writeFile(join(second, "revive.mjs"), "");
    await assert.rejects(findRevive({ appHome: home }), /Multiple Revive mods/);
    assert.equal((await findRevive({ appHome: home, revivePath: path })).path, path);
    await assert.rejects(findRevive({ appHome: home, revivePath: "relative/revive.mjs" }), /absolute path/);
    await assert.rejects(
      findRevive({ appHome: home, revivePath: join(home, "missing.mjs") }),
      /configured Revive Engine/,
    );
    await assert.rejects(findRevive({ appHome: home, revivePath: home }), /configured Revive Engine/);
  });
});

test("list uses the installed engine and selected core, preserving session fields", async () => {
  await fixture(async ({ client, path, home, core, calls }) => {
    const data = await client.list();
    assert.equal(data.installation.path, path);
    assert.deepEqual(data.entries, [interrupted]);
    assert.deepEqual(await calls(), [{ args: ["list"], core, session: "test-session", home }]);
  });
});

test("an inherited terminal/socket and REVIVE_HC cannot redirect the configured engine", async () => {
  const keys = ["HC_TERMINAL_ID", "HC_TERMINAL_SOCKET", "HC_SOCKET", "HC_SESSION", "REVIVE_HC"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    for (const key of keys) process.env[key] = "wrong-inherited-target";
    await fixture(async ({ client, calls, core }) => {
      await client.list();
      const call = (await calls())[0];
      assert.equal(call.core, core);
      assert.equal(call.session, "test-session");
      assert.equal(call.terminal, undefined);
      assert.equal(call.socket, undefined);
    });
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("engine records map to recovery controls without enabling running or unrecorded resumes", () => {
  for (const state of ["lost", "interrupted", "failed"]) {
    assert.equal(reviveControls({ ...interrupted, state }).resume, true);
  }
  assert.equal(reviveControls({ ...interrupted, state: "running" }).resume, false);
  assert.equal(reviveControls({ ...interrupted, state: "future-state" }).resume, false);
  assert.equal(reviveControls(unrecorded).resume, false);
  assert.equal(reviveControls(unrecorded).auto, false);
  assert.equal(reviveControls(unrecorded).remember, true);
  assert.equal(reviveControls({ ...unrecorded, rememberable: false }).remember, false);
  assert.equal(reviveControls({ ...interrupted, rec: null }).auto, false);
  assert.equal(reviveTitle(interrupted), "Codex");
  assert.equal(reviveState(unrecorded), "Not remembered");
});

test("manual environment needs and refused folders remain visible without Resume", () => {
  const needs = reviveControls({ ...interrupted, rec: { ...interrupted.rec!, needs: ["CODEX_HOME"] } });
  assert.equal(needs.resume, false);
  assert.match(needs.reason!, /CODEX_HOME/);
  const folder = reviveControls({ ...interrupted, rec: { ...interrupted.rec!, cwdRefused: "/missing" } });
  assert.equal(folder.resume, false);
  assert.match(folder.reason!, /working folder/);
});

test("resume rechecks the selected session and delegates to the engine with an explicit terminal", async () => {
  await fixture(async ({ client, calls }) => {
    await client.resume(interrupted);
    assert.deepEqual(
      (await calls()).map((c) => c.args),
      [["list"], ["resume", "t7n"]],
    );
  });
});

test("automatic recovery changes use explicit on/off values on remembered sessions", async () => {
  await fixture(async ({ client, calls }) => {
    await client.setAuto(interrupted, false);
    await client.setAuto(interrupted, true);
    assert.deepEqual(
      (await calls()).map((c) => c.args),
      [["list"], ["auto", "t7n", "off"], ["list"], ["auto", "t7n", "on"]],
    );
  });
});

test("Remember delegates adoption only for eligible unrecorded sessions", async () => {
  await fixture(async ({ client, payload, calls }) => {
    await payload({ entries: [unrecorded] });
    await client.remember(unrecorded);
    assert.deepEqual(
      (await calls()).map((c) => c.args),
      [["list"], ["adopt", "t7n"]],
    );
    await assert.rejects(client.setAuto(unrecorded, false), /Remember this session/);
    await payload({ entries: [{ ...unrecorded, rememberable: false, rememberWhy: "session is ambiguous" }] });
    await assert.rejects(client.remember(unrecorded), /session is ambiguous/);
    assert.equal((await calls()).filter((c) => c.args[0] === "adopt").length, 1);
  });
});

test("stale selections cannot mutate a different session in the same terminal", async () => {
  await fixture(async ({ client, payload, calls }) => {
    await payload({ entries: [{ ...interrupted, rec: { ...interrupted.rec!, session: "different-session" } }] });
    await assert.rejects(client.resume(interrupted), /session changed/);
    await assert.rejects(client.setAuto(interrupted, false), /session changed/);
    await payload({ entries: [] });
    await assert.rejects(client.remember(unrecorded), /session changed/);
    assert.ok((await calls()).every((c) => c.args[0] === "list"));
  });
});

test("resume rechecks state and never types into a session that has resumed since selection", async () => {
  await fixture(async ({ client, payload, calls }) => {
    await payload({ entries: [{ ...interrupted, state: "running" }] });
    await assert.rejects(client.resume(interrupted), /does not need recovery/);
    assert.deepEqual(
      (await calls()).map((c) => c.args),
      [["list"]],
    );
  });
});

test("remote sessions are excluded and remote action requests fail before executing an engine", async () => {
  const remote = { ...interrupted, address: "vps/t7n" };
  assert.deepEqual(parseReviveEntries(JSON.stringify({ entries: [interrupted, remote] })), [interrupted]);
  assert.equal(reviveControls(remote).resume, false);
  assert.equal(reviveControls(remote).auto, false);
  await fixture(async ({ client, calls }) => {
    await assert.rejects(client.resume(remote), /local terminals only/);
    await assert.rejects(client.setAuto(remote, true), /local terminals only/);
    await assert.rejects(client.remember(remote), /local terminals only/);
    assert.deepEqual(await calls(), []);
  });
});

test("malformed/incompatible engine responses fail clearly instead of becoming an empty list", () => {
  assert.throws(() => parseReviveEntries("not json"), /invalid JSON/);
  assert.throws(() => parseReviveEntries("{}"), /did not return a session list/);
  assert.throws(() => parseReviveEntries('{"entries":[{}]}'), /terminal address/);
  assert.throws(() => parseReviveEntries(JSON.stringify({ entries: [interrupted, interrupted] })), /terminal address/);
  assert.throws(
    () =>
      parseReviveEntries(JSON.stringify({ entries: [{ ...interrupted, rec: { ...interrupted.rec, auto: "off" } }] })),
    /invalid session record/,
  );
  assert.deepEqual(parseReviveEntries('{"entries":[]}'), []);
});

test("engine failures are surfaced without retrying Resume", async () => {
  await fixture(async ({ client, payload, calls }) => {
    await payload({ entries: [interrupted], failure: "t7n is busy with another program. Quit it first." });
    await assert.rejects(client.resume(interrupted), /busy with another program/);
    assert.deepEqual(
      (await calls()).map((c) => c.args),
      [["list"], ["resume", "t7n"]],
    );
  });
});

test("missing Node or Core binaries never fall back after an explicit preference", async () => {
  await fixture(async ({ path, core }) => {
    await assert.rejects(
      new ReviveClient({ revivePath: path, corePath: core, nodePath: "/no/such/node" }).list(),
      /configured node/,
    );
    await assert.rejects(
      new ReviveClient({ revivePath: path, corePath: "/no/such/hc", nodePath: process.execPath }).list(),
      /configured hc/,
    );
  });
});
