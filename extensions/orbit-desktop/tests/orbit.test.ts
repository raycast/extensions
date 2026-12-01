import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import test, { type TestContext } from "node:test";
import {
  parseProjects,
  projectDeepLink,
  readWorkspace,
} from "../src/lib/orbit.ts";
import { projectInitials } from "../src/lib/project-icons.ts";
import { detectConnection } from "../src/lib/installation.ts";
import {
  appendNotes,
  appendScratchpad,
  createTask,
  parseProjectDetails,
  projectContent,
  readProject,
  resourceUrl,
} from "../src/lib/projects.ts";
import { readAttention, summarizeInspection } from "../src/lib/attention.ts";

const projectId = "11111111-1111-4111-8111-111111111111";
function installation(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "orbit-autodetect-"));
  const home = join(root, "User Home");
  const app = join(root, "Personal Apps", "Renamed Orbit.app");
  const php = join(app, "Contents", "Resources", "build", "php", "php");
  const artisan = join(app, "Contents", "Resources", "build", "app", "artisan");
  const data = join(home, "Library", "Application Support", "orbit");
  const database = join(data, "database", "database.sqlite");
  const storage = join(data, "storage");
  for (const directory of [
    join(php, ".."),
    join(artisan, ".."),
    join(database, ".."),
    storage,
  ])
    mkdirSync(directory, { recursive: true });
  writeFileSync(php, "runtime fixture", { mode: 0o755 });
  writeFileSync(artisan, "entrypoint fixture");
  writeFileSync(database, "database fixture");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return {
    root,
    home,
    app,
    php,
    artisan,
    database,
    storage,
    applications: [{ path: app, bundleId: "com.spacemancodes.orbit" }],
  };
}

test("detects Orbit by app identifier in a custom directory without pasted configuration", async (t) => {
  const fixture = installation(t);
  assert.deepEqual(await detectConnection(fixture.applications, fixture.home), {
    command: fixture.php,
    args: [fixture.artisan, "mcp:start", "orbit"],
    env: {
      DB_CONNECTION: "sqlite",
      DB_DATABASE: fixture.database,
      LARAVEL_STORAGE_PATH: fixture.storage,
      NATIVEPHP_RUNNING: "false",
    },
  });
});

test("rejects unrelated apps and missing bundled runtimes", async (t) => {
  const fixture = installation(t);
  await assert.rejects(detectConnection([], fixture.home), /not installed/);
  await assert.rejects(
    detectConnection(
      [{ path: fixture.app, bundleId: "com.example.orbit" }],
      fixture.home,
    ),
    /not installed/,
  );
  await assert.rejects(
    detectConnection(
      [{ path: "relative/Orbit.app", bundleId: "com.spacemancodes.orbit" }],
      fixture.home,
    ),
    /not installed/,
  );
  rmSync(fixture.php);
  await assert.rejects(
    detectConnection(fixture.applications, fixture.home),
    /runtime is unavailable/,
  );
});

test("asks for Orbit's first launch without creating a missing workspace", async (t) => {
  const fixture = installation(t);
  rmSync(fixture.database);
  await assert.rejects(
    detectConnection(fixture.applications, fixture.home),
    /Open Orbit once/,
  );
  assert.equal(existsSync(fixture.database), false);
  mkdirSync(fixture.database);
  await assert.rejects(
    detectConnection(fixture.applications, fixture.home),
    /Open Orbit once/,
  );
});

test("validates executable and workspace read permissions", async (t) => {
  const fixture = installation(t);
  chmodSync(fixture.php, 0o644);
  await assert.rejects(
    detectConnection(fixture.applications, fixture.home),
    /runtime is unavailable/,
  );
  chmodSync(fixture.php, 0o755);
  chmodSync(fixture.database, 0o000);
  await assert.rejects(
    detectConnection(fixture.applications, fixture.home),
    /cannot read Orbit/,
  );
});

test("rediscovers the runtime after Orbit moves instead of keeping stale paths", async (t) => {
  const fixture = installation(t);
  const moved = join(fixture.root, "Moved Orbit.app");
  renameSync(fixture.app, moved);
  await assert.rejects(
    detectConnection(fixture.applications, fixture.home),
    /runtime is unavailable/,
  );
  const connection = await detectConnection(
    [{ path: moved, bundleId: "com.spacemancodes.orbit" }],
    fixture.home,
  );
  assert.equal(
    connection.command,
    join(moved, "Contents", "Resources", "build", "php", "php"),
  );
  assert.equal(connection.env?.DB_DATABASE, fixture.database);
});

test("opens projects in the installed Orbit app and rejects unsafe targets", () => {
  assert.equal(projectDeepLink(projectId), `orbit://projects/${projectId}`);
  assert.throws(() => projectDeepLink("../settings"));
  assert.equal(
    projectDeepLink(projectId, { kind: "task", id: projectId }),
    `orbit://projects/${projectId}?tab=board&task=${projectId}`,
  );
  assert.equal(
    projectDeepLink(projectId, { kind: "document", id: projectId }),
    `orbit://projects/${projectId}?tab=documents&document=${projectId}`,
  );
  assert.equal(
    projectDeepLink(projectId, { kind: "scratchpad" }),
    `orbit://projects/${projectId}?tab=overview&scratchpad=1`,
  );
  assert.equal(
    projectDeepLink(projectId, { kind: "dependencies", filter: "security" }),
    `orbit://projects/${projectId}?tab=dependencies&filter=security`,
  );
  assert.throws(() =>
    projectDeepLink(projectId, { kind: "task", id: "../settings" }),
  );
});

test("repository links normalize SSH remotes while unsafe web URLs are rejected", () => {
  assert.equal(
    resourceUrl("git@github.com:example/project.git", true),
    "https://github.com/example/project",
  );
  assert.equal(
    resourceUrl("ssh://git@gitlab.com/group/project.git", true),
    "https://gitlab.com/group/project",
  );
  assert.equal(
    resourceUrl("https://github.com/example/project.git", true),
    "https://github.com/example/project",
  );
  assert.equal(
    resourceUrl("https://orbitdesktop.com"),
    "https://orbitdesktop.com/",
  );
  for (const value of [
    "mailto:hello@example.com",
    "tel:+441234567890",
    "vscode://file/tmp/project",
    "phpstorm://open?file=/tmp/project",
  ]) {
    assert.equal(resourceUrl(value), value);
    assert.equal(resourceUrl(value, true), undefined);
  }
  for (const value of [
    "javascript:alert(1)",
    "file:///etc/passwd",
    "https://user:token@example.com",
    "not a URL",
  ])
    assert.equal(resourceUrl(value), undefined);
});

test("scratchpad appends preserve the existing prefix and captured formatting", () => {
  assert.equal(
    appendNotes("Original", "  indented\n"),
    "Original\n\n  indented\n",
  );
  assert.equal(appendNotes("Original\n", "New"), "Original\n\nNew");
  assert.equal(appendNotes("Original\n\n", "New"), "Original\n\nNew");
  assert.equal(appendNotes("", "First note"), "First note");
  assert.throws(() => appendNotes("Original", " \n"), /Enter/);
  assert.throws(() => appendNotes("a".repeat(50_000), "New"), /50,000/);
});

test("accepts an empty workspace and rejects incompatible project data", () => {
  assert.deepEqual(parseProjects([]), []);
  assert.throws(() => parseProjects({ projects: [] }));
  assert.throws(() => parseProjects([{ id: projectId, name: "Orbit" }]));
});

function fixture(t: TestContext, mode = "success") {
  const directory = mkdtempSync(join(tmpdir(), "orbit-raycast-test-"));
  const stateFile = join(directory, "state.json");
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return {
    connection: {
      command: process.execPath,
      args: [
        fileURLToPath(new URL("./fixtures/orbit-server.mjs", import.meta.url)),
      ],
      env: { FIXTURE_MODE: mode, FIXTURE_STATE: stateFile },
    },
    state: () =>
      JSON.parse(readFileSync(stateFile, "utf8")) as {
        pid: number;
        methods: string[];
        tools: string[];
        calls: { name: string; arguments: Record<string, unknown> }[];
      },
  };
}

function assertExited(pid: number) {
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
}

test("task creation reads the current revision and sends only the new task fields", async (t) => {
  const server = fixture(t);
  await createTask(
    server.connection,
    projectId,
    "44444444-4444-4444-8444-444444444444",
    "  New task  ",
    "Description",
  );
  assert.deepEqual(
    server.state().calls.map((call) => call.name),
    ["read-project-tool", "manage-board-tool"],
  );
  assert.deepEqual(server.state().calls[1].arguments, {
    project_id: projectId,
    revision: 7,
    action: "task.save",
    column_id: "44444444-4444-4444-8444-444444444444",
    title: "New task",
    description: "Description",
  });
  assertExited(server.state().pid);
});

test("scratchpad saves use the latest exact baseline and preserve existing notes", async (t) => {
  const server = fixture(t);
  await appendScratchpad(server.connection, projectId, "New note");
  assert.deepEqual(server.state().calls[1].arguments, {
    action: "scratchpad",
    project_id: projectId,
    revision: 7,
    baseline: "Existing notes\n",
    scratchpad: "Existing notes\n\nNew note",
  });
  assertExited(server.state().pid);
});

for (const mode of ["write-conflict", "write-no-ack"]) {
  test(`${mode} never retries a task or scratchpad write automatically`, async (t) => {
    for (const action of ["task", "scratchpad"]) {
      const server = fixture(t, mode);
      const request =
        action === "task"
          ? createTask(
              server.connection,
              projectId,
              "44444444-4444-4444-8444-444444444444",
              "New",
              "",
            )
          : appendScratchpad(server.connection, projectId, "New");
      await assert.rejects(
        request,
        mode === "write-conflict" ? /rejected/ : /avoid adding it twice/,
      );
      assert.equal(
        server.state().calls.filter((call) => call.name.startsWith("manage-"))
          .length,
        1,
      );
      assertExited(server.state().pid);
    }
  });
}

test("task validation and removed columns cannot send writes", async (t) => {
  const server = fixture(t, "no-columns");
  await assert.rejects(
    createTask(server.connection, projectId, projectId, "New", ""),
    /no longer available/,
  );
  assert.ok(!server.state().tools.some((tool) => tool.startsWith("manage-")));
  await assert.rejects(
    createTask(server.connection, projectId, projectId, " ", ""),
    /title/,
  );
  await assert.rejects(
    createTask(server.connection, projectId, projectId, "a".repeat(256), ""),
    /255/,
  );
  await assert.rejects(
    appendScratchpad(server.connection, projectId, " \n"),
    /Enter/,
  );
});

test("content indexing includes document bodies and tasks from their project columns", async (t) => {
  const server = fixture(t);
  const details = await readProject(server.connection, projectId);
  details.board[0].tasks.push({
    id: projectId,
    title: "Fix launch",
    description: "Reproduce the startup issue",
    tags: ["bug"],
  });
  const project = {
    id: projectId,
    name: "Orbit",
    status: "Live",
    description: null,
    has_local_copy: true,
    details,
  };
  const items = projectContent([project]);
  assert.equal(items.length, 2);
  assert.equal(items[0].kind, "document");
  assert.ok(items[0].body.includes("Install dependencies"));
  assert.equal(items[1].column, "Backlog");
  assert.deepEqual(items[1].tags, ["bug"]);
  assert.throws(() =>
    parseProjectDetails({ ...details, revision: 0 }, projectId),
  );
  assert.throws(() =>
    parseProjectDetails(
      { ...details, id: "22222222-2222-4222-8222-222222222222" },
      projectId,
    ),
  );
  assert.throws(() =>
    parseProjectDetails(
      { ...details, folders: [{ id: projectId, path: "relative" }] },
      projectId,
    ),
  );
});

test("attention counts deduplicate packages and reject stale or unavailable results", () => {
  const pkg = {
    ecosystem: "python",
    name: "Some_Package",
    current: "1.0",
    latest: "2.0",
    advisories: [{ id: "one" }, { id: "two" }],
  };
  const check = {
    fingerprint: "current",
    packages: [pkg, { ...pkg, name: "some-package" }],
    unavailable: 0,
    skipped: 0,
    checked_at: "2026-12-01T12:00:00Z",
  };
  const root = {
    id: projectId,
    scan_state: "Current",
    scan_error: null,
    snapshot: {
      fingerprint: "current",
      files: { "package.json": { state: "Current" } },
    },
    security: check,
    outdated: check,
  };
  const summarize = (overrides = {}, availability = "Available") =>
    summarizeInspection([
      { availability, package_roots: [{ ...root, ...overrides }] },
    ]);
  assert.deepEqual(summarize(), {
    security: 1,
    outdated: 1,
    incomplete: false,
    hasRoots: true,
    checkedAt: "2026-12-01T12:00:00Z",
  });
  assert.equal(
    summarize({ security: { ...check, fingerprint: "old" } }).security,
    0,
  );
  assert.equal(summarize({ security: null }).incomplete, true);
  assert.equal(
    summarize({ outdated: { ...check, unavailable: 1 } }).incomplete,
    true,
  );
  assert.equal(summarize({}, "Missing folder").security, 0);
  assert.equal(summarize({}, "Missing folder").incomplete, true);
  assert.equal(
    summarize({
      snapshot: {
        fingerprint: "current",
        files: { "package.json": { state: "Missing file" } },
      },
    }).security,
    0,
  );
});

test("Needs Attention reads saved inspection results without starting any checks", async (t) => {
  const server = fixture(t);
  const rows = await readAttention(server.connection);
  assert.equal(rows[0].summary.security, 1);
  assert.equal(rows[0].summary.outdated, 1);
  assert.deepEqual(server.state().calls, [
    {
      name: "read-project-tool",
      arguments: { project_id: projectId, section: "inspection" },
    },
  ]);
  assertExited(server.state().pid);
});

test("reads projects and icon metadata using read-only tools and closes the process", async (t) => {
  const server = fixture(t);
  const projects = await readWorkspace(server.connection);
  assert.equal(projects[0].name, "Orbit");
  assert.equal(projects[0].id, projectId);
  assert.equal(projects[0].has_local_copy, true);
  assert.deepEqual(server.state().methods, [
    "initialize",
    "notifications/initialized",
    "tools/call",
    "tools/call",
  ]);
  assert.deepEqual(server.state().tools, [
    "read-workspace-tool",
    "read-project-tool",
  ]);
  assertExited(server.state().pid);
});

test("shows the list before loading emoji and complete uploaded icons", async (t) => {
  const server = fixture(t, "mixed-icons");
  const updates: { name: string; icon?: string }[][] = [];
  const projects = await readWorkspace(
    server.connection,
    undefined,
    (projects) =>
      updates.push(projects.map(({ name, icon }) => ({ name, icon }))),
  );
  assert.equal(updates[0].length, 3);
  assert.equal(updates[0][0].icon, undefined);
  assert.equal(projects[0].icon, "🪐");
  assert.ok(projects[1].icon?.startsWith("data:image/png;base64,"));
  assert.equal(
    Buffer.from(projects[1].icon!.split(",")[1], "base64").length,
    70_068,
  );
  assert.equal(projects[2].icon, undefined);
  assert.equal(
    server.state().tools.filter((tool) => tool === "read-asset-tool").length,
    2,
  );
  assertExited(server.state().pid);
});

for (const mode of ["icon-missing", "icon-bad-offset", "icon-oversize"]) {
  test(`${mode} falls back to initials without losing the project`, async (t) => {
    const server = fixture(t, mode);
    const projects = await readWorkspace(server.connection);
    assert.equal(projects[0].name, "Orbit");
    assert.equal(projects[0].icon, undefined);
    assertExited(server.state().pid);
  });
}

test("matches Orbit's initials for Unicode names and escapes SVG text", () => {
  for (const [name, initial] of [
    ["🪐 Orbit", "O"],
    ["_-42 tasks", "4"],
    ["日本語", "日"],
    ["ßeta", "S"],
    ["&", "&amp;"],
    ["", "?"],
  ]) {
    const icons = projectInitials(name);
    const light = Buffer.from(icons.light.split(",")[1], "base64").toString();
    assert.ok(light.includes(`>${initial}</text>`));
    assert.notEqual(icons.light, icons.dark);
  }
});

for (const mode of ["tool-error", "invalid-json", "invalid-project"]) {
  test(`reports ${mode} without exposing server output and closes the process`, async (t) => {
    const server = fixture(t, mode);
    await assert.rejects(
      readWorkspace(server.connection),
      /Orbit|project|content/,
    );
    assertExited(server.state().pid);
  });
}

for (const mode of ["hang", "hang-initialize"]) {
  test(`cancels ${mode} when the command closes and cleans up`, async (t) => {
    const server = fixture(t, mode);
    const controller = new AbortController();
    const request = readWorkspace(server.connection, controller.signal);
    const rejected = assert.rejects(request, { name: "AbortError" });
    const expectedMethod = mode === "hang" ? "tools/call" : "initialize";
    let started = false;
    for (let attempt = 0; attempt < 200; attempt++) {
      try {
        started = server.state().methods.includes(expectedMethod);
      } catch {
        // The fixture has not written its state yet.
      }
      if (started) break;
      await setTimeout(10);
    }
    controller.abort();
    await rejected;
    assert.ok(
      started,
      "The server received the pending request before cancellation",
    );
    assertExited(server.state().pid);
  });
}

test("a missing executable produces a connection error", async () => {
  await assert.rejects(
    readWorkspace({ command: "/nonexistent/orbit-php", args: [] }),
    /Orbit|project|content/,
  );
});

test(
  "a server that never initializes times out and closes",
  { timeout: 15_000 },
  async (t) => {
    const server = fixture(t, "hang-initialize");
    await assert.rejects(
      readWorkspace(server.connection),
      /Orbit|project|content/,
    );
    assertExited(server.state().pid);
  },
);
