import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { agentCliCommand, agentDeeplink } from "../src/agents.ts";
import { editorArgs, jetBrainsApps } from "../src/editors.ts";
import { parsePRs } from "../src/prs.ts";
import { readResumeCard, readWidgetStreams } from "../src/widget-streams.ts";
import {
  inspectWorkstream,
  searchWorkstreamMentions,
  workstreamFromUri,
} from "../src/workstream-context.ts";
import {
  activityLabel,
  createArgs,
  filterStreams,
  findExecutable,
  isRepoActive,
  listStreamMetadata,
  listStreams,
  listTemplates,
  mergeStreamStatus,
  MissingCliError,
  readPaths,
  readStatus,
  relativeTime,
  summarizeActivity,
  workstream,
  WorkstreamError,
} from "../src/workstream.ts";
import type { Repository, StreamSummary } from "../src/workstream.ts";

test("uses explicit repository activity and falls back to local Git status", () => {
  const repo: Repository = {
    alias: "web",
    path: "/streams/feature/web",
    base_path: "/repos/web",
    branch: "feature",
    dirty_count: 0,
    untracked_count: 0,
    ahead: 0,
    behind: 0,
    submodules: "none",
  };
  assert.equal(isRepoActive(repo), false);
  assert.equal(
    isRepoActive({ ...repo, behind: 2, submodules: "uninitialized" }),
    false,
  );
  assert.equal(isRepoActive({ ...repo, active: false, ahead: 1 }), false);
  assert.equal(isRepoActive({ ...repo, active: true }), true);

  const repos: Repository[] = [
    repo,
    { ...repo, ahead: 1 },
    { ...repo, dirty_count: 1 },
    { ...repo, untracked_count: 1 },
    { ...repo, submodules: "dirty" },
  ];
  assert.equal(summarizeActivity([]), 0);
  assert.equal(summarizeActivity(repos), 4);
  assert.equal(
    activityLabel(repos.length, summarizeActivity(repos)),
    "4/5 active",
  );
  assert.equal(activityLabel(1, 0), "Untouched");
  assert.equal(activityLabel(1), "1 repo");
});

test("maps GitHub CLI pull request states", () => {
  const fields = {
    number: 42,
    title: "Add an activity signal",
    url: "https://github.com/example/web/pull/42",
  };
  const cases = [
    ["OPEN", false, "open"],
    ["OPEN", true, "draft"],
    ["CLOSED", true, "closed"],
    ["MERGED", false, "merged"],
  ] as const;
  for (const [state, isDraft, status] of cases) {
    assert.deepEqual(
      parsePRs(JSON.stringify([{ ...fields, state, isDraft }])),
      {
        ...fields,
        status,
      },
    );
  }
  assert.deepEqual(parsePRs("[]"), { status: "none" });
  assert.throws(() => parsePRs("[{}]"), /Unexpected pull request response/);
  assert.throws(() => parsePRs("{}"), /Unexpected pull request response/);
});

test("opens the repository set in a new editor workspace", () => {
  const root = "/streams/feature";
  const paths = [`${root}/web app`, `${root}/api`];
  assert.deepEqual(editorArgs("vscode", root, paths), [
    "--new-window",
    ...paths,
  ]);
  assert.deepEqual(editorArgs("zed", root, paths), ["--new", ...paths]);
  assert.deepEqual(editorArgs("zed", root, []), ["--new", root]);
});

test("offers installed JetBrains editors and excludes Toolbox", () => {
  const ide = {
    name: "GoLand",
    path: "/Applications/GoLand.app",
    bundleId: "com.jetbrains.goland",
  };
  const android = {
    name: "Android Studio",
    path: "/Applications/Android Studio.app",
    bundleId: "com.google.android.studio",
  };
  const toolbox = {
    name: "JetBrains Toolbox",
    path: "/Applications/Toolbox.app",
    bundleId: "com.jetbrains.toolbox",
  };
  assert.deepEqual(jetBrainsApps([toolbox, ide, android]), [ide, android]);
});

test("filters workstreams and formats relative lease timestamps", () => {
  const streams: StreamSummary[] = [
    { name: "a", path: "/tmp/a", repo_count: 2, owner: "human:jose", clean: true },
    { name: "b", path: "/tmp/b", repo_count: 3, owner: "agent:claude", clean: false },
    { name: "c", path: "/tmp/c", repo_count: 1, owner: "idle", clean: true },
  ];
  assert.deepEqual(
    filterStreams(streams, "mine", "human:jose").map((s) => s.name),
    ["a"],
  );
  assert.deepEqual(
    filterStreams(streams, "agents").map((s) => s.name),
    ["b"],
  );
  assert.deepEqual(
    filterStreams(streams, "idle").map((s) => s.name),
    ["c"],
  );
  assert.deepEqual(
    filterStreams(streams, "dirty").map((s) => s.name),
    ["b"],
  );
  const now = Date.parse("2026-12-05T20:00:00Z");
  assert.equal(relativeTime("2026-12-05T19:59:30Z", now), "just now");
  assert.equal(relativeTime("2026-12-05T18:00:00Z", now), "2h ago");
});

test("shows current stream metadata while Git status is pending", () => {
  const info = { name: "a", path: "/tmp/a", repo_count: 2, owner: "idle" };
  const summary = { ...info, clean: false, active_repos: 1 };
  const newStream = { ...info, name: "b", path: "/tmp/b" };
  const claimed = { ...info, owner: "agent:tester" };
  const changedRepos = { ...info, repo_count: 3 };

  assert.deepEqual(mergeStreamStatus([info], undefined), [info]);
  const streams = mergeStreamStatus([claimed, newStream], [summary]);
  assert.deepEqual(streams, [{ ...summary, owner: claimed.owner }, newStream]);
  assert.deepEqual(filterStreams(streams, "dirty"), [streams[0]]);
  assert.deepEqual(mergeStreamStatus([changedRepos], [summary]), [changedRepos]);
  assert.deepEqual(mergeStreamStatus([], [summary]), []);
});

test("loads widget inventory and validates resume history using only the metadata CLI read", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "workstream-resume-card-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const binaryPath = join(dir, "workstream");
  await writeFile(
    binaryPath,
    '#!/bin/sh\nprintf "%s\\n" "$*" >> "$0.log"\n/bin/cat "$0.json"\n',
    { mode: 0o755 },
  );
  const visit = {
    name: "demo",
    path: "/streams/demo",
    launcher: { agent: "codex-app" },
    openedAt: 1,
    count: 1,
  } as const;
  const stream = {
    name: visit.name,
    path: visit.path,
    repo_count: 2,
    owner: "idle",
  };
  const settings = { binaryPath, editor: "vscode" } as const;
  const respond = (envelope: unknown) =>
    writeFile(binaryPath + ".json", JSON.stringify(envelope));

  await respond({ ok: true, data: [stream] });
  assert.deepEqual(await readWidgetStreams(settings), [stream]);
  assert.deepEqual(await readResumeCard(settings, visit), {
    status: "ready",
    visit,
  });
  assert.deepEqual(await readResumeCard(settings, undefined), {
    status: "no-history",
  });
  await respond({ ok: true, data: [{ ...stream, path: "/other/demo" }] });
  assert.deepEqual(await readResumeCard(settings, visit), {
    status: "removed",
  });
  await respond({ ok: true, data: [{ ...stream, name: "renamed" }] });
  assert.deepEqual(await readResumeCard(settings, visit), {
    status: "removed",
  });
  await respond({ ok: true, data: [] });
  assert.deepEqual(await readWidgetStreams(settings), []);
  assert.deepEqual(await readResumeCard(settings, visit), { status: "empty" });
  await respond({
    ok: false,
    error: { code: "INVALID_INPUT", message: "unknown flag: --metadata-only" },
  });
  assert.equal(await readWidgetStreams(settings), undefined);
  assert.deepEqual(await readResumeCard(settings, visit), {
    status: "unsupported",
  });
  await respond({
    ok: false,
    error: { code: "INVALID_INPUT", message: "invalid configuration" },
  });
  await assert.rejects(readWidgetStreams(settings), /invalid configuration/);
  await assert.rejects(
    readResumeCard(settings, visit),
    /invalid configuration/,
  );
  await assert.rejects(
    readResumeCard({ binaryPath: join(dir, "missing") }, visit),
    MissingCliError,
  );
  const calls = (await readFile(binaryPath + ".log", "utf8"))
    .trim()
    .split("\n");
  assert.deepEqual(calls, Array(11).fill("--json list --metadata-only"));
});

test("builds copyable shell commands for agent CLIs only", () => {
  assert.equal(
    agentCliCommand("codex-cli", "/streams/feature"),
    "cd '/streams/feature' && codex",
  );
  assert.equal(
    agentCliCommand("claude-cli", "/streams/my stream"),
    "cd '/streams/my stream' && claude",
  );
  assert.equal(
    agentCliCommand("antigravity-cli", "/streams/it's here"),
    "cd '/streams/it'\\''s here' && agy",
  );
  for (const app of ["codex-app", "claude-app", "antigravity-app"] as const) {
    assert.equal(agentCliCommand(app, "/streams/feature"), null);
  }
});

test("builds deeplinks for agent desktop apps", () => {
  const path = "/Users/astrojose/streams/feat auth";
  assert.equal(
    agentDeeplink("codex-app", path),
    "codex://new?path=%2FUsers%2Fastrojose%2Fstreams%2Ffeat%20auth",
  );
  assert.equal(
    agentDeeplink("claude-app", path),
    "claude-cli://open?cwd=%2FUsers%2Fastrojose%2Fstreams%2Ffeat%20auth",
  );
  assert.equal(
    agentDeeplink("antigravity-app", path),
    "antigravity://file/Users/astrojose/streams/feat%20auth",
  );
});

test("passes config and management actions to the actual Workstream CLI", async (t) => {
  const dir = await realpath(
    await mkdtemp(join(tmpdir(), "workstream-raycast-")),
  );
  t.after(() => rm(dir, { recursive: true, force: true }));
  const binaryPath =
    process.env.WORKSTREAM_TEST_BINARY ||
    (await findExecutable("workstream", [
      join(process.env.HOME ?? "", "go", "bin", "workstream"),
    ]));
  assert.ok(binaryPath, "Install Workstream or set WORKSTREAM_TEST_BINARY");
  const configPath = join(dir, "config.toml");
  const settings = { binaryPath, configPath };
  await writeFile(
    configPath,
    'streams_dir = "./streams"\ndefault_owner = "human:tester"\n',
  );
  await workstream(settings, ["init"]);
  const base = join(dir, "web app");
  execFileSync("git", ["init", "-q", "-b", "main", base]);
  execFileSync("git", [
    "-C",
    base,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.invalid",
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "Initial",
  ]);

  await workstream(settings, createArgs("demo", "", "", ""));
  await workstream(settings, ["claim", "--by", "agent:tester", "--", "demo"]);
  await assert.rejects(
    workstream(settings, ["release", "--", "demo"]),
    (error: unknown) =>
      error instanceof WorkstreamError && error.code === "LEASE_CONFLICT",
  );
  await workstream(settings, [
    "add",
    "--stream",
    "demo",
    "--by",
    "agent:tester",
    "--",
    base,
  ]);
  const status = await readStatus(settings, "demo");
  assert.equal(status.lease?.owner, "agent:tester");
  assert.equal(status.repos[0].path, join(dir, "streams", "demo", "web app"));
  assert.deepEqual(await readPaths(settings, "demo"), {
    path: status.path,
    repos: [status.repos[0].path],
  });
  assert.equal((await listStreams(settings))[0].repo_count, 1);
  const mentions = await searchWorkstreamMentions(settings, "DE");
  assert.deepEqual(mentions, [
    { title: "demo", description: "agent:tester · 1 repo", uri: "workstream://stream/demo" },
  ]);
  const context = await inspectWorkstream(settings, workstreamFromUri(mentions[0].uri));
  assert.equal(context.lease?.owner, "agent:tester");
  assert.equal(context.repos[0].branch, "demo");
  assert.equal("path" in context, false);
  assert.equal("path" in context.repos[0], false);
  assert.throws(() => workstreamFromUri("workstream://stream/%2e%2e"), /Invalid workstream reference/);
  const metadata = await listStreamMetadata(settings);
  if (metadata !== undefined) {
    assert.deepEqual(metadata, [
      { name: "demo", path: status.path, repo_count: 1, owner: "agent:tester" },
    ]);
  }
  await workstream(settings, [
    "template",
    "save",
    "--stream",
    "demo",
    "--description",
    "Example",
    "--",
    "example",
  ]);
  assert.deepEqual(
    (await listTemplates(settings)).map((template) => template.name),
    ["example"],
  );

  await writeFile(join(status.repos[0].path, "dirty"), "keep me");
  await assert.rejects(
    workstream(settings, ["rm", "--by", "agent:tester", "--", "demo"]),
    (error: unknown) =>
      error instanceof WorkstreamError &&
      error.code === "DIRTY_WORKTREE" &&
      error.message.includes("web app"),
  );
  await rm(join(status.repos[0].path, "dirty"));
  await workstream(settings, ["release", "--by", "agent:tester", "--", "demo"]);
  await workstream(settings, ["rm", "--", "demo"]);
  assert.deepEqual(await listStreams(settings), []);

  const script = join(
    import.meta.dirname,
    "..",
    "scripts",
    "open-workstream.sh",
  );
  assert.throws(
    () =>
      execFileSync("/bin/bash", [script, "missing"], {
        env: {
          ...process.env,
          WORKSTREAM_CONFIG: configPath,
          WORKSTREAM_BIN: binaryPath,
        },
        stdio: "pipe",
      }),
    (error: unknown) =>
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      error.status === 3,
  );
});
