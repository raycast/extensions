// Runs this extension's client against a real botd server, next to botd's
// own `bot` CLI, to check that both front ends see the same daemon.
//
//   BOTD_BIN=/path/to/botd BOT_BIN=/path/to/bot npm test
//
// Skipped when BOTD_BIN is unset. The server runs in a temporary home, with
// test/fixtures/bin/claude standing in for Claude Code signed out, so every
// turn fails fast and costs nothing.
import assert from "node:assert/strict";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { connect, createProject, readShell, startSession, waitForTurn } from "../src/botd.ts";
import { BotdError, type Connection } from "../src/protocol/connection.ts";
import type { ShellSnapshot } from "../src/protocol/types.ts";
import { applyShellChanges } from "../src/shell.ts";

const BOTD = process.env.BOTD_BIN;
const BOT = process.env.BOT_BIN;
const run = promisify(execFile);

let home = "";
let server: ChildProcess | undefined;
let env: NodeJS.ProcessEnv = {};
const socket = () => join(home, "run", "botd", "server.sock");

before(async () => {
  if (!BOTD) return;
  home = mkdtempSync(join(tmpdir(), "botd-raycast-"));
  for (const dir of ["config", "data", "state", "cache", "run"]) mkdirSync(join(home, dir), { mode: 0o700 });
  env = {
    PATH: `${join(import.meta.dirname, "fixtures", "bin")}:${process.env.PATH}`,
    HOME: home,
    XDG_CONFIG_HOME: join(home, "config"),
    XDG_DATA_HOME: join(home, "data"),
    XDG_STATE_HOME: join(home, "state"),
    XDG_CACHE_HOME: join(home, "cache"),
    XDG_RUNTIME_DIR: join(home, "run"),
  };
  server = spawn(BOTD, [], { env, stdio: "ignore" });
  for (let i = 0; i < 100 && !existsSync(socket()); i++) await new Promise((r) => setTimeout(r, 100));
});

after(() => {
  server?.kill();
  if (home) rmSync(home, { recursive: true, force: true });
});

test("nothing at the socket reads as botd not running", { skip: !BOTD }, async () => {
  await assert.rejects(connect(join(home, "nowhere.sock")), (e: unknown) => e instanceof BotdError && e.code === "not_running");
});

test("a client on the local socket is an operator", { skip: !BOTD }, async () => {
  const conn = await connect(socket());
  assert.equal(conn.hello.protocol, 1);
  assert.equal(conn.hello.role, "operator");
  conn.close();
});

test("two front ends see each other's sessions live", { skip: !BOTD }, async () => {
  const watcher = await connect(socket());
  const driver = await connect(socket());
  let shell: ShellSnapshot | undefined;
  const seen = new Promise<void>((resolve) => {
    void watcher.subscribe({ kind: "shell" }, (frame) => {
      if (frame.type === "snapshot" && frame.body.kind === "shell") shell = frame.body;
      if (frame.type === "event" && frame.body.kind === "shell" && shell) shell = applyShellChanges(shell, frame.body.changes);
      if (shell?.threads.some((t) => t.title === "From Raycast")) resolve();
    });
  });
  const root = join(home, "project");
  mkdirSync(root);
  const project = await createProject(driver, root, "project");
  const { thread, turn } = await startSession(driver, { project, title: "From Raycast", text: "hello" });
  await seen;
  const result = await waitForTurn(driver, thread, turn, 30_000);
  assert.equal(result.state, "settled");
  assert.equal(result.transcript.thread?.turns[0].prompt_dropped, false);
  watcher.close();
  driver.close();
});

test("a session started by the bot CLI shows up for this client", { skip: !BOTD || !BOT }, async () => {
  const root = join(home, "cli-project");
  mkdirSync(root);
  const { stdout } = await run(BOT!, ["new", "--project", root, "--title", "From the CLI", "hello"], { env });
  const id = stdout.trim().split(/\s+/).at(-1);
  const conn: Connection = await connect(socket());
  const shell = await readShell(conn);
  conn.close();
  const session = shell.threads.find((t) => t.id === id);
  assert.equal(session?.title, "From the CLI");
  assert.ok(shell.projects.some((p) => p.root === root));
});

test("an empty first message is refused before a session is created", { skip: !BOTD }, async () => {
  const conn = await connect(socket());
  const before = (await readShell(conn)).threads.length;
  const project = (await readShell(conn)).projects[0].id;
  await assert.rejects(startSession(conn, { project, title: "Empty", text: "  " }), /empty/);
  assert.equal((await readShell(conn)).threads.length, before);
  conn.close();
});

test("a server that closes before its hello is an error, not a hang", async () => {
  const dir = mkdtempSync(join(tmpdir(), "botd-raycast-sock-"));
  const path = join(dir, "s.sock");
  const server = createServer((s) => s.end());
  await new Promise<void>((r) => server.listen(path, r));
  await assert.rejects(connect(path), (e: unknown) => e instanceof BotdError && e.code === "closed");
  server.close();
  rmSync(dir, { recursive: true, force: true });
});
