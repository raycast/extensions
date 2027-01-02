import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readChats } from "../src/chats.ts";

test("chat refresh applies new revisions and excludes archived and other-space chats", async t => {
  const dir = await mkdtemp(join(tmpdir(), "ask-chats-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, "app-store"));
  const state = {
    store: { chats: [[2, 5], [3, 6]] },
    left_sidebar: { chat_spaces: { 2: 1, 3: 2 }, chat_times: {} },
  };
  const changes = [
    { set: [["left_sidebar", "chat_spaces", "1"], 1] },
    { set: [["left_sidebar", "chat_times", "1"], 100] },
    { splice: [["store", "chats"], 0, 0, [[1, 7]]] },
    { set: [["store", "chats", "0", "1"], 8] },
  ];
  await writeFile(join(dir, "app-recent.json"), JSON.stringify({ changes }));
  for (const [id, revision] of [[1, 8], [2, 5], [3, 6]]) {
    await writeFile(join(dir, "app-store", `chat-${id}.${revision}.json`), JSON.stringify({
      id, archived: id === 2, title: "Test", messages: [[true, "question"], [false, "answer"]],
    }));
  }
  const chats = await readChats(state, 1, dir);
  assert.deepEqual(chats.map(c => c.id), [1]);
  assert.equal(chats[0].messages.length, 2);
  assert.equal(chats[0].updated, 100);
});

test("widget summaries use creation time when needed and omit message previews", async t => {
  const dir = await mkdtemp(join(tmpdir(), "ask-widget-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, "app-store"));
  const state = {
    store: { chats: [[1, 1], [2, 1], [3, 1], [4, 1]] },
    left_sidebar: { chat_spaces: { 1: 1, 2: 1, 3: 1, 4: 1 }, chat_times: { 2: 50, 3: 10, 4: 60 } },
  };
  for (const id of [1, 2, 3, 4]) {
    await writeFile(join(dir, "app-store", `chat-${id}.1.json`), JSON.stringify({
      id, created: 30, archived: id === 4, messages: [[true, "private"]],
    }));
  }
  const chats = await readChats(state, 1, dir, 2);
  assert.deepEqual(chats.map(chat => chat.id), [2, 1]);
  assert.equal(chats[0].title, "Untitled Chat");
  assert.deepEqual(chats[0].messages, []);
});
