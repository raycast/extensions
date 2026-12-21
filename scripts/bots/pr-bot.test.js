import assert from "node:assert/strict";
import { test } from "node:test";
import { getOctokit } from "@actions/github";
import run from "./pr-bot.ts";

const repo = { owner: "raycast", repo: "extensions" };
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
const pr = {
  number: 35622,
  created_at: minutesAgo(15),
  updated_at: minutesAgo(15),
  base: { ref: "main" },
  head: { sha: "abc" },
  user: { login: "contributor" },
};

function fixture(pulls = [pr], paths = ["extensions/noderings/package.json"]) {
  const comments = [];
  const labels = [];
  let fileRequests = 0;
  const github = getOctokit("test", {
    request: {
      async fetch(url, init) {
        const path = decodeURIComponent(new URL(url).pathname).replace("/repos/raycast/extensions", "");
        if (path === "/pulls") return Response.json(pulls);
        if (path === "/pulls/35622/files") {
          fileRequests++;
          return Response.json(paths.map((filename) => ({ filename, status: "added" })));
        }
        if (path === "/contents/.github/CODEOWNERS") return new Response("");
        if (path === "/contents/extensions/noderings/package.json") {
          return new Response(JSON.stringify({ platforms: ["macOS", "Windows"] }));
        }
        if (path === "/issues/35622/labels") {
          if (init.method === "POST") labels.push(...JSON.parse(init.body).labels);
          return Response.json(labels.map((name) => ({ name })));
        }
        if (path === "/issues/35622/comments") {
          if (init.method === "POST") comments.push({ ...JSON.parse(init.body), user: { login: "raycastbot" } });
          return Response.json(comments);
        }
        throw new Error(`Unexpected request: ${init.method} ${url}`);
      },
    },
  });
  return {
    comments, labels,
    fileRequests: () => fileRequests,
    scan: () => run({ github, context: { eventName: "schedule", repo } }),
    open: () => run({ github, context: {
      eventName: "pull_request_target", repo, issue: { ...repo, number: pr.number },
      payload: { pull_request: pr, sender: pr.user },
    } }),
  };
}

test("recovers a missed opening once, even after a reviewer comments", async () => {
  const bot = fixture();
  bot.comments.push({ user: { login: "reviewer" } });
  await bot.scan();
  await bot.scan();
  assert.equal(bot.comments.length, 2);
  assert.match(bot.comments[1].body, /Congratulations/);
  assert.deepEqual(bot.labels, ["new extension", "platform: macOS", "platform: Windows"]);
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
