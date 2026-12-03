import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import harness from "../../tests/harness.cjs";

const { fixture, track } = harness;
const loadSource = createRequire(import.meta.url);
const { moveItem, playbackUris, commitQueueOrder } = loadSource("../api/queueOrder.ts");

const song = (id) => ({ uri: `spotify:track:${id}` });

test("moveItem places a song above or below a neighbor", () => {
  const items = ["a", "b", "c", "d"];
  assert.deepEqual(moveItem(items, 2, 1), ["a", "c", "b", "d"]);
  assert.deepEqual(moveItem(items, 1, 2), ["a", "c", "b", "d"]);
  assert.deepEqual(moveItem(items, 3, 0), ["d", "a", "b", "c"]);
  assert.deepEqual(moveItem(items, 0, 3), ["b", "c", "d", "a"]);
  assert.deepEqual(items, ["a", "b", "c", "d"]);
});

test("moveItem rejects a position outside the queue", () => {
  assert.throws(() => moveItem(["a"], 0, 1), /outside the queue/);
  assert.throws(() => moveItem(["a", "b"], -1, 0), /outside the queue/);
});

test("playbackUris keeps the current song first and preserves the new order", () => {
  assert.deepEqual(playbackUris("spotify:track:now", [song("c"), song("a"), song("b")]), [
    "spotify:track:now",
    "spotify:track:c",
    "spotify:track:a",
    "spotify:track:b",
  ]);
});

test("playbackUris accepts episodes and rejects local files", () => {
  assert.deepEqual(playbackUris("spotify:episode:ep", [{ uri: "spotify:episode:next" }]), [
    "spotify:episode:ep",
    "spotify:episode:next",
  ]);
  assert.throws(() => playbackUris("spotify:track:now", [{ uri: "spotify:local:song", is_local: true }]), /local file/);
  assert.throws(() => playbackUris(undefined, [song("only")]), /another song/);
});

function queued(current, upcoming) {
  return {
    currently_playing: { uri: `spotify:track:${current}` },
    queue: upcoming.map((item) => ({ uri: item.uri })),
  };
}

test("commitQueueOrder resumes the current song at the same position", async () => {
  const client = fixture();
  const requests = [];
  const displayed = [song("c"), song("a")];
  client.getMePlayerQueue = async () => queued("now", displayed);
  client.getMePlayerCurrentlyPlaying = async () => ({
    item: track("now"),
    progress_ms: 15000,
    is_playing: true,
  });
  client.putMePlayerPlay = async (body) => requests.push(body);
  assert.deepEqual(await commitQueueOrder(displayed, [song("a"), song("c")]), { pauseFailed: false });
  assert.deepEqual(requests, [
    {
      uris: ["spotify:track:now", "spotify:track:a", "spotify:track:c"],
      position_ms: 15000,
    },
  ]);
});

test("commitQueueOrder pauses again when playback was paused", async () => {
  const client = fixture();
  const requests = [];
  const displayed = [song("next")];
  client.getMePlayerQueue = async () => queued("now", displayed);
  client.getMePlayerCurrentlyPlaying = async () => ({
    item: track("now"),
    progress_ms: 8000,
    is_playing: false,
  });
  client.putMePlayerPlay = async (body) => requests.push(["play", body]);
  client.putMePlayerPause = async () => requests.push(["pause"]);
  assert.deepEqual(await commitQueueOrder(displayed, [song("next")]), { pauseFailed: false });
  assert.deepEqual(requests, [
    ["play", { uris: ["spotify:track:now", "spotify:track:next"], position_ms: 8000 }],
    ["pause"],
  ]);
});

test("a pause failure keeps the new queue instead of pretending the move was undone", async () => {
  const client = fixture();
  const displayed = [song("next")];
  client.getMePlayerQueue = async () => queued("now", displayed);
  client.getMePlayerCurrentlyPlaying = async () => ({
    item: track("now"),
    progress_ms: 8000,
    is_playing: false,
  });
  client.putMePlayerPlay = async () => {};
  client.putMePlayerPause = async () => {
    throw new Error("Pause failed");
  };
  assert.deepEqual(await commitQueueOrder(displayed, [song("next")]), { pauseFailed: true });
});

test("commitQueueOrder rejects a move when Spotify's queue no longer matches the list", async () => {
  const client = fixture();
  const requests = [];
  client.getMePlayerQueue = async () => queued("now", [song("other")]);
  client.putMePlayerPlay = async (body) => requests.push(body);
  await assert.rejects(commitQueueOrder([song("c"), song("a")], [song("a"), song("c")]), /queue changed/);
  assert.equal(requests.length, 0);
});

test("commitQueueOrder rejects a song added after the playback lookup", async () => {
  const client = fixture();
  const requests = [];
  const displayed = [song("b"), song("c")];
  let calls = 0;
  client.getMePlayerQueue = async () => {
    calls += 1;
    return calls === 1 ? queued("now", displayed) : queued("now", [...displayed, song("d")]);
  };
  client.getMePlayerCurrentlyPlaying = async () => ({
    item: track("now"),
    progress_ms: 15000,
    is_playing: true,
  });
  client.putMePlayerPlay = async (body) => requests.push(body);
  await assert.rejects(commitQueueOrder(displayed, [song("c"), song("b")]), /queue changed/);
  assert.equal(requests.length, 0);
  assert.equal(calls, 2);
});

test("a newer play request cancels a queue rewrite before it pauses", async () => {
  const client = fixture();
  const { play } = loadSource("../api/play.ts");
  const requests = [];
  let release;
  const displayed = [song("next")];
  client.getMePlayerQueue = async () => queued("now", displayed);
  client.getMePlayerCurrentlyPlaying = () =>
    new Promise((resolve) => {
      release = () => resolve({ item: track("now"), progress_ms: 1000, is_playing: false });
    });
  client.putMePlayerPlay = async (body) => requests.push(body);
  client.putMePlayerPause = async () => requests.push("pause");
  const pending = commitQueueOrder(displayed, [song("later")]);
  await Promise.resolve();
  assert.equal(typeof release, "function");
  await play({ uris: ["spotify:track:newer"] });
  release();
  await pending;
  assert.deepEqual(requests, [{ uris: ["spotify:track:newer"] }]);
});
