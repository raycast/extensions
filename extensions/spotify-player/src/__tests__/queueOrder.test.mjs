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
  assert.deepEqual(requests[0].uris, ["spotify:track:now", "spotify:track:a", "spotify:track:c"]);
  assert.ok(requests[0].position_ms >= 15000 && requests[0].position_ms < 16000);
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

test("commitQueueOrder adds the time spent checking the queue to a playing song", async () => {
  const client = fixture();
  const requests = [];
  const displayed = [song("next")];
  let queueCalls = 0;
  client.getMePlayerQueue = async () => {
    queueCalls += 1;
    if (queueCalls === 2) await new Promise((resolve) => setTimeout(resolve, 50));
    return queued("now", displayed);
  };
  client.getMePlayerCurrentlyPlaying = async () => ({
    item: track("now"),
    progress_ms: 15000,
    is_playing: true,
  });
  client.putMePlayerPlay = async (body) => requests.push(body);
  assert.deepEqual(await commitQueueOrder(displayed, [song("next")]), { pauseFailed: false });
  assert.ok(requests[0].position_ms >= 15040 && requests[0].position_ms < 16000);
});

test("commitQueueOrder refuses to replay after the song changes during a long wait", async () => {
  const client = fixture();
  const requests = [];
  const displayed = [song("next")];
  let queueCalls = 0;
  let reads = 0;
  client.getMePlayerQueue = async () => {
    queueCalls += 1;
    if (queueCalls === 2) await new Promise((resolve) => setTimeout(resolve, 1100));
    return queued("now", displayed);
  };
  client.getMePlayerCurrentlyPlaying = async () => {
    reads += 1;
    return {
      item: track(reads === 1 ? "now" : "other"),
      progress_ms: 15000,
      is_playing: true,
    };
  };
  client.putMePlayerPlay = async (body) => requests.push(body);
  await assert.rejects(commitQueueOrder(displayed, [song("next")]), /queue changed/);
  assert.equal(requests.length, 0);
  assert.equal(reads, 2);
});

test("commitQueueOrder keeps the time spent on the position recheck", async () => {
  const client = fixture();
  const requests = [];
  const displayed = [song("next")];
  let queueCalls = 0;
  client.getMePlayerQueue = async () => {
    queueCalls += 1;
    if (queueCalls === 2) await new Promise((resolve) => setTimeout(resolve, 1100));
    if (queueCalls === 3) await new Promise((resolve) => setTimeout(resolve, 200));
    return queued("now", displayed);
  };
  client.getMePlayerCurrentlyPlaying = async () => ({
    item: track("now"),
    progress_ms: 15000,
    is_playing: true,
  });
  client.putMePlayerPlay = async (body) => requests.push(body);
  assert.deepEqual(await commitQueueOrder(displayed, [song("next")]), { pauseFailed: false });
  assert.equal(queueCalls, 3);
  assert.ok(requests[0].position_ms >= 15150 && requests[0].position_ms < 16000);
});

test("commitQueueOrder keeps a song added during the position recheck", async () => {
  const client = fixture();
  const requests = [];
  const displayed = [song("b"), song("c")];
  let queueCalls = 0;
  client.getMePlayerQueue = async () => {
    queueCalls += 1;
    if (queueCalls === 2) await new Promise((resolve) => setTimeout(resolve, 1100));
    if (queueCalls >= 3) return queued("now", [...displayed, song("added")]);
    return queued("now", displayed);
  };
  client.getMePlayerCurrentlyPlaying = async () => ({
    item: track("now"),
    progress_ms: 15000,
    is_playing: true,
  });
  client.putMePlayerPlay = async (body) => requests.push(body);
  await assert.rejects(commitQueueOrder(displayed, [song("c"), song("b")]), /queue changed/);
  assert.equal(requests.length, 0);
  assert.equal(queueCalls, 3);
});

test("a newer play during the pause wait is not paused", async () => {
  const client = fixture();
  const { play } = loadSource("../api/play.ts");
  const requests = [];
  const displayed = [song("next")];
  client.getMePlayerQueue = async () => queued("now", displayed);
  client.getMePlayerCurrentlyPlaying = async () => ({
    item: track("now"),
    progress_ms: 1000,
    is_playing: false,
  });
  client.putMePlayerPlay = async (body) => requests.push(body);
  let started = false;
  client.putMePlayerPause = (_body, opts) =>
    new Promise((resolve, reject) => {
      started = true;
      const fail = () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      if (opts?.signal?.aborted) fail();
      opts?.signal?.addEventListener("abort", fail, { once: true });
    });
  const pending = commitQueueOrder(displayed, [song("later")]);
  const deadline = Date.now() + 500;
  while (!started && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(started, true);
  await play({ uris: ["spotify:track:newer"] });
  assert.equal(await pending, undefined);
  assert.deepEqual(
    requests.map((body) => body.uris[0]),
    ["spotify:track:now", "spotify:track:newer"],
  );
});

test("a rate-limit retry does not pause after the caller aborts", async () => {
  const { withRateLimitRetry, clearRateLimitForTests } = loadSource("../helpers/rateLimitRetry.ts");
  clearRateLimitForTests();
  let calls = 0;
  const controller = new AbortController();
  const fetchFn = async () => {
    calls += 1;
    controller.abort();
    return new Response(null, { status: 429, headers: { "Retry-After": "30" } });
  };
  const pending = withRateLimitRetry(fetchFn)("https://api.spotify.com/v1/me/player/pause", {
    method: "PUT",
    signal: controller.signal,
  });
  try {
    await assert.rejects(pending, (error) => error.name === "AbortError");
    assert.equal(calls, 1);
  } finally {
    clearRateLimitForTests();
  }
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
