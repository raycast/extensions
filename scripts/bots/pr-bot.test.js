import assert from "node:assert/strict";
import { test } from "node:test";
import { getOctokit } from "@actions/github";
import { findMissedReplies, runWorker } from "./pr-bot.ts";

const repo = { owner: "raycast", repo: "extensions" };
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
const pr = {
  number: 35622,
  state: "open",
  created_at: minutesAgo(15),
  updated_at: minutesAgo(15),
  base: { ref: "main" },
  head: { sha: "abc" },
  user: { login: "contributor" },
};

function fixture(pulls = [pr], paths = ["extensions/noderings/package.json"]) {
  const head = { manifest: { platforms: ["macOS", "Windows"] }, files: ["package.json"], existing: false };
  const comments = [];
  const labels = [];
  let fileRequests = 0;
  const github = getOctokit("test", {
    request: {
      async fetch(url, init) {
        const path = decodeURIComponent(new URL(url).pathname).replace("/repos/raycast/extensions", "");
        if (path === "/pulls") return Response.json(pulls);
        if (path === "/pulls/35622") return Response.json(pr);
        if (path === "/pulls/35622/files") {
          fileRequests++;
          return Response.json(paths.map((file) => typeof file === "string" ? { filename: file } : file));
        }
        if (path === "/contents/.github/CODEOWNERS") {
          return new Response(head.existing ? "/extensions/noderings @contributor" : "");
        }
        if (path === "/contents/.github/extensionName2Folder.json") return new Response("{}");
        if (path === "/issues") return Response.json([]);
        if (path.startsWith("/contents/extensions/noderings")) {
          assert.equal(new URL(url).searchParams.get("ref"), pr.head.sha);
          if (path.endsWith("/package.json")) return new Response(JSON.stringify(head.manifest));
          return Response.json(head.files.map((name) => ({ name })));
        }
        if (path === "/issues/35622/labels") {
          if (init.method === "POST") {
            for (const name of JSON.parse(init.body).labels) if (!labels.includes(name)) labels.push(name);
          }
          return Response.json(labels.map((name) => ({ name })));
        }
        if (init.method === "DELETE" && path.startsWith("/issues/35622/labels/")) {
          const index = labels.indexOf(path.split("/").pop());
          assert.ok(index >= 0);
          labels.splice(index, 1);
          return Response.json([]);
        }
        if (path === "/issues/comments/1" && init.method === "PATCH") {
          return Response.json(Object.assign(comments.find((c) => c.id === 1), JSON.parse(init.body)));
        }
        if (path === "/issues/35622/comments") {
          if (init.method === "POST") comments.push({ id: 1, ...JSON.parse(init.body), user: { login: "raycastbot" } });
          return Response.json(comments);
        }
        throw new Error(`Unexpected request: ${init.method} ${url}`);
      },
    },
  });
  return {
    comments, labels, head,
    fileRequests: () => fileRequests,
    discover: () => findMissedReplies(github, repo),
    recover: (number) => runWorker(github, repo, number, true),
    async scan() {
      for (const number of await this.discover()) await this.recover(number);
    },
    open: () => runWorker(github, repo, pr.number, false),
  };
}

test("recovers a missed opening once, even after a reviewer comments", async () => {
  const bot = fixture();
  bot.comments.push({ user: { login: "reviewer" } });
  await bot.scan();
  await bot.scan();
  assert.equal(bot.comments.length, 2);
  assert.match(bot.comments[1].body, /Congratulations/);
  assert.deepEqual(bot.labels.sort(), ["new extension", "platform: Windows", "platform: macOS"]);
  assert.equal(bot.fileRequests(), 1);
});

test("opening still replies immediately and the scan skips it", async () => {
  const bot = fixture();
  await bot.open();
  assert.equal(bot.comments.length, 1);
  await bot.scan();
  assert.equal(bot.fileRequests(), 1);
});

test("recovery ignores active, unrelated, bot-authored and old PRs", async () => {
  const bot = fixture([
    { ...pr, updated_at: minutesAgo(1) },
    { ...pr, base: { ref: "feature" } },
    { ...pr, user: { login: "raycastbot" } },
    { ...pr, created_at: minutesAgo(121) },
  ]);
  await bot.scan();
  assert.equal(bot.fileRequests(), 0);
});

test("only single-extension changes qualify for recovery", async () => {
  for (const paths of [["docs/index.md"], ["extensions/a/foo", "extensions/b/bar"]]) {
    const bot = fixture([pr], paths);
    await bot.scan();
    assert.deepEqual(bot.labels, []);
    assert.deepEqual(bot.comments, []);
  }
});

test("a push between discovery and recovery produces one welcome comment", async () => {
  const bot = fixture();
  const [number] = await bot.discover();
  assert.equal(number, pr.number);
  await bot.open();
  await bot.recover(number);
  assert.equal(bot.comments.length, 1);
  assert.equal(bot.fileRequests(), 1);
});

test("a move between extensions skips labels and owner notifications", async () => {
  const bot = fixture([pr], [{ filename: "extensions/b/foo", previous_filename: "extensions/a/foo" }]);
  await bot.open();
  assert.deepEqual(bot.labels, []);
  assert.deepEqual(bot.comments, []);
});

for (const existing of [false, true]) {
  test(`syncs tools on ${existing ? "existing" : "new"} extensions across pushes`, async () => {
    const bot = fixture();
    bot.head.existing = existing;
    bot.labels.push("needs review");
    for (const tools of [[], [{ name: "search" }], [], [{ name: "search" }], undefined]) {
      bot.head.manifest.tools = tools;
      await bot.open();
      assert.equal(bot.labels.includes("AI Extension"), Boolean(tools?.length));
      assert.ok(bot.labels.includes("needs review"));
    }
    assert.equal(bot.comments.length, 1);
  });
}

test("AI configuration keeps the label until the last config is removed", async () => {
  const bot = fixture([pr], ["extensions/noderings/src/index.ts"]);
  bot.head.manifest.tools = [];
  for (const name of ["ai.json", "ai.yaml", "ai.json5"]) {
    bot.head.files = ["package.json", name];
    await bot.open();
    assert.ok(bot.labels.includes("AI Extension"));
  }
  bot.head.files = ["package.json"];
  await bot.open();
  assert.ok(!bot.labels.includes("AI Extension"));
});

test("an unreadable manifest preserves labels and still welcomes the author", async () => {
  const bot = fixture();
  bot.labels.push("AI Extension");
  bot.head.manifest = undefined;
  await bot.open();
  assert.ok(bot.labels.includes("AI Extension"));
  assert.equal(bot.comments.length, 1);
});

test("widget and platform changes leave unrelated labels intact", async () => {
  const bot = fixture();
  bot.labels.push("needs review");
  bot.head.manifest.widgets = [{ name: "status" }];
  await bot.open();
  assert.ok(bot.labels.includes("Widget"));
  assert.ok(bot.labels.includes("platform: Windows"));
  bot.head.manifest = { widgets: [] };
  await bot.open();
  assert.deepEqual(bot.labels.sort(), ["needs review", "new extension", "platform: macOS"]);
});
