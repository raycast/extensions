import { test } from "node:test";
import assert from "node:assert/strict";
import harness from "../../tests/harness.cjs";
const { React, fixture, resetStats, track, toasts, host } = harness;
import { act, create } from "react-test-renderer";
import { createRequire } from "node:module";
// The fixture loader selects/transpiles current or baseline TypeScript at runtime.
const loadSource = createRequire(import.meta.url);
const { skipToQueueItem, selectedPosition, judgeLanding } = loadSource("../api/skipToQueueItem.ts");
const TrackListItem = loadSource("../components/TrackListItem.tsx").default;
const QueueCommand = loadSource("../queue.tsx").default;
const { SpotifyScriptType } = loadSource("../helpers/script.ts");
const { renumberQueue } = loadSource("../helpers/queueEntries.ts");

const tick = () => new Promise((r) => setImmediate(r));
async function settle() {
  for (let n = 0; n < 45; n++) await act(tick);
}

const uri = (id) => `spotify:track:${id}`;

// The list as the user saw it: the playing item, then the upcoming ones.
const listedOf = (state) => [state.current ?? null, ...state.queue];

// A fake Spotify player. Skips move through the queue: `dropSkips` lists skips (1-based) the device ignores,
// `failSkips` lists skips that fail with a network error, `skipBy` is how many songs one skip moves, and with
// `applyAfterMs` skips take effect that late. Like Spotify, pausing while paused or resuming while playing fails with
// "Restriction violated", and after a pause or resume the playback state reports the old value `lag` more times.
// Tests can also set these on the returned state while it runs:
// - `gate`: a promise that holds the queue reads made after skipping, which check where a jump landed
// - `pauseGate` and `pauseError`: hold a pause open, then fail it
// - `restrictAll`: Spotify refuses every pause and resume
// - `lookupFails`: looking up the playback state fails
// - `staleQueue` and `staleReads`: the next `staleReads` queue reads return `staleQueue`
function player({
  current = "now",
  queue = ["a", "b", "c", "d", "e"],
  dropSkips = [],
  failSkips = [],
  skipBy = 1,
  nextError,
  isPlaying = true,
  lag = 0,
  applyAfterMs = 0,
  pauseDelayMs = 0,
} = {}) {
  const state = {
    current: current ? uri(current) : undefined,
    queue: queue.map(uri),
    skips: 0,
    inFlight: 0,
    peakInFlight: 0,
    queueReads: 0,
    played: [],
    isPlaying,
    stale: 0,
    // How far into the playing song Spotify reports playback, in milliseconds.
    progress: 60000,
    // The pause and resume commands Spotify carried out, in order.
    commands: [],
  };
  const restricted = () => new Error("Player command failed: Restriction violated");
  const client = fixture();
  // Songs are named after their URIs, so list items have titles.
  state.snapshot = () => ({
    currently_playing: state.current ? { uri: state.current, name: state.current } : null,
    // Like Spotify, which returns only about 20 upcoming items, return at most `state.window` of them.
    queue: state.queue.slice(0, state.window ?? Infinity).map((u) => ({ uri: u, name: u })),
  });
  client.getMePlayerQueue = async () => {
    state.queueReads++;
    if (state.skips > 0) await state.gate;
    if (state.staleReads > 0) {
      state.staleReads--;
      return state.staleQueue;
    }
    return state.snapshot();
  };
  client.getMePlayer = async () => {
    if (state.lookupFails) throw new Error("Fixture lookup failure");
    const reported = state.stale > 0 ? !state.isPlaying : state.isPlaying;
    if (state.stale > 0) state.stale--;
    return {
      is_playing: reported,
      progress_ms: state.current ? state.progress : undefined,
      item: state.current ? { uri: state.current } : null,
    };
  };
  client.putMePlayerPause = async () => {
    if (pauseDelayMs) await new Promise((r) => setTimeout(r, pauseDelayMs));
    await state.pauseGate;
    if (state.pauseError) throw new Error(state.pauseError);
    if (state.restrictAll || !state.isPlaying) throw restricted();
    state.commands.push("pause");
    state.isPlaying = false;
    state.stale = lag;
  };
  client.postMePlayerNext = async () => {
    if (nextError) throw new Error(nextError);
    const skip = ++state.skips;
    state.inFlight++;
    state.peakInFlight = Math.max(state.peakInFlight, state.inFlight);
    await new Promise((r) => setImmediate(r));
    state.inFlight--;
    if (failSkips.includes(skip)) throw new Error("Fixture network error");
    if (dropSkips.includes(skip)) return;
    const apply = () => {
      for (let n = 0; n < skipBy; n++) state.current = state.queue.shift();
    };
    // A slow device accepts the skip but plays the next song later.
    if (applyAfterMs) setTimeout(apply, applyAfterMs);
    else apply();
  };
  client.putMePlayerPlay = async (body) => {
    const resume = !body?.uris && !body?.context_uri;
    if (state.restrictAll || (state.isPlaying && resume)) throw restricted();
    state.commands.push("play");
    state.played.push(body);
    state.isPlaying = true;
    state.stale = lag;
  };
  return state;
}

test("the Queue command shows the playing song above the upcoming ones", async () => {
  resetStats();
  const client = fixture();
  // Full track objects, so the list items have titles.
  client.getMePlayerQueue = async () => ({
    currently_playing: track("now"),
    queue: ["a", "b"].map((id) => track(id)),
  });
  let renderer;
  await act(async () => {
    renderer = create(React.createElement(QueueCommand));
  });
  await settle();
  const sections = renderer.root.findAllByType("List.Section");
  assert.deepEqual(
    sections.map((section) => section.props.title),
    ["Now Playing", "Next Up"],
  );
  const titles = (section) => section.findAllByType("List.Item").map((item) => item.props.title);
  assert.deepEqual(titles(sections[0]), ["Song now"]);
  assert.deepEqual(titles(sections[1]), ["Song a", "Song b"]);
  // Only the playing song shows the equalizer. This fixture has no playback state, which counts as playing.
  assert.deepEqual(renderer.root.findAllByType("List.Item").map(equalizerIcon), ["playing.gif", null, null]);
  await act(async () => renderer.unmount());
});

const equalizerIcon = (item) =>
  item.props.accessories.map((a) => a.icon?.source).find((source) => /^(playing|paused)\./.test(source ?? "")) ?? null;

test("the playing song shows still bars while playback is paused", async () => {
  resetStats();
  const client = fixture();
  client.getMePlayerQueue = async () => ({ currently_playing: track("now"), queue: [track("a")] });
  client.getMePlayer = async () => ({ is_playing: false });
  let renderer;
  await act(async () => {
    renderer = create(React.createElement(QueueCommand));
  });
  await settle();
  const items = renderer.root.findAllByType("List.Item");
  assert.deepEqual(items.map(equalizerIcon), ["paused.png", null]);
  assert.equal(items[0].props.accessories[0].tooltip, "Paused");
  await act(async () => renderer.unmount());
});

async function renderQueueItem(id, index, onPlay) {
  let renderer;
  await act(async () => {
    renderer = create(
      React.createElement(TrackListItem, {
        track: { ...track(id), uri: uri(id) },
        queuePosition: { index, onPlay },
      }),
    );
  });
  const [primary] = renderer.root.findAllByType("Action");
  assert.equal(primary.props.title, "Play");
  return { renderer, primary };
}

test("selectedPosition finds the picked copy, follows a moved queue and refuses to guess", () => {
  const list = (ids) => ids.split("").map((id) => (id === "-" ? null : uri(id)));
  const listed = list("nabac");
  // Unchanged: the position the user picked.
  assert.equal(selectedPosition(listed, uri("b"), 2, listed), 2);
  // The same song queued twice plays from the copy the user picked.
  assert.equal(selectedPosition(listed, uri("a"), 3, listed), 3);
  // The queue moved on by one, so the second a is now one closer.
  assert.equal(selectedPosition(list("abac"), uri("a"), 3, listed), 2);
  // Moved on to the picked song itself: it's playing, so no skips.
  assert.equal(selectedPosition(list("ac"), uri("a"), 3, listed), 0);
  // Moved past the picked song.
  assert.throws(() => selectedPosition(list("c"), uri("a"), 3, listed), /no longer in the queue/);
  // Lists that can't be lined up: a song queued once is still found, one queued twice is refused.
  // Another app put x at the front of the queue, so the lists can't be lined up.
  const changed = list("nxabac");
  assert.equal(selectedPosition(changed, uri("b"), 2, listed), 3);
  assert.throws(() => selectedPosition(changed, uri("a"), 3, listed), /isn't clear which copy/);
  assert.throws(() => selectedPosition(changed, uri("gone"), 1, listed), /no longer in the queue/);
});

test("judgeLanding tells copies apart using only the songs that were in view", () => {
  const list = (ids) => ids.split("").map(uri);
  // Picked the second b of now,a,b,c,b,c,d, 4 skips in.
  const fresh = list("nabcbcd");
  assert.equal(judgeLanding(fresh, 4, uri("b"), list("cd")), "reached");
  // Songs that came into view after the jump are ignored, even another copy of b.
  assert.equal(judgeLanding(fresh, 4, uri("b"), list("cdbx")), "reached");
  // Stopped on the first b: c,b,c,d follows. The next song matches, but the one after it doesn't.
  assert.equal(judgeLanding(fresh, 4, uri("b"), list("cbcd")), "short");
  // The picked copy was last in view, so what follows both copies can look the same.
  assert.equal(judgeLanding(list("nabcb"), 4, uri("b"), list("cb")), "unclear");
  assert.equal(judgeLanding(list("nabcb"), 4, uri("b"), list("xy")), "reached");
  // The queue changed some other way, so neither copy fits.
  assert.equal(judgeLanding(fresh, 4, uri("b"), list("zz")), "unclear");
});

test("playing a queued song skips forward to it and keeps the rest of the queue", async () => {
  resetStats();
  const state = player();
  const { landed } = await skipToQueueItem(uri("c"), 2);
  // The skips go out together.
  assert.equal(state.skips, 3);
  assert.equal(state.peakInFlight, 3);
  assert.equal(await landed, "reached");
  // One queue read to count the skips, then the first check runs right away and finds the song.
  assert.equal(state.queueReads, 2);
  assert.equal(state.current, uri("c"));
  assert.deepEqual(state.queue, [uri("d"), uri("e")]);
  assert.deepEqual(state.played, []);
});

test("a device that applies the skips late is not skipped past the song", async () => {
  resetStats();
  const state = player({ applyAfterMs: 2500 });
  const { landed } = await skipToQueueItem(uri("c"), 2);
  assert.equal(state.current, uri("now"));
  assert.equal(await landed, "reached");
  assert.equal(state.skips, 3);
  assert.equal(state.current, uri("c"));
  assert.deepEqual(state.queue, [uri("d"), uri("e")]);
});

test("a skip the device dropped is reported as stopping short, not made up", async () => {
  resetStats();
  const state = player({ dropSkips: [2] });
  const { landed } = await skipToQueueItem(uri("c"), 2);
  assert.equal(await landed, "short");
  assert.equal(state.skips, 3);
  assert.equal(state.current, uri("b"));
});

test("a skip that failed while others went through is reported as stopping short instead of failing", async () => {
  resetStats();
  const state = player({ failSkips: [3] });
  const { landed } = await skipToQueueItem(uri("c"), 2);
  assert.equal(await landed, "short");
  assert.equal(state.current, uri("b"));
});

test("a jump started while another is running is refused, until the first one has landed", async () => {
  resetStats();
  const state = player();
  let release;
  state.gate = new Promise((resolve) => (release = resolve));
  const first = skipToQueueItem(uri("b"), 1);
  // Refused at once, before the first jump has even read the queue.
  await assert.rejects(skipToQueueItem(uri("d"), 3), /Still skipping ahead/);
  const { landed } = await first;
  // The skips are sent, but the landing check is held open, so the jump still counts as running.
  await assert.rejects(skipToQueueItem(uri("d"), 3), /Still skipping ahead/);
  await assert.rejects(skipToQueueItem(uri("b"), 1), /Still skipping ahead/);
  assert.equal(state.skips, 2);
  release();
  assert.equal(await landed, "reached");
  // Once it has landed, the next jump counts from where playback is now.
  const second = await skipToQueueItem(uri("d"), 1);
  assert.equal(await second.landed, "reached");
  assert.equal(state.skips, 4);
  assert.equal(state.current, uri("d"));
  assert.deepEqual(state.queue, [uri("e")]);
});

test("Enter on another song while a jump is running says Still skipping ahead and skips nothing", async () => {
  resetStats();
  toasts.length = 0;
  const state = player();
  let release;
  state.gate = new Promise((resolve) => (release = resolve));
  const { renderer } = await openQueue();
  const row = (id) => renderer.root.findAllByType("List.Item").find((item) => item.props.title === uri(id));
  const play = (id) => row(id).findAllByType("Action")[0].props.onAction();
  const jumping = play("b");
  await settle();
  assert.equal(state.skips, 2);
  const refused = play("d");
  await settle();
  // A spinner, not an error, and it stays while the first jump is still being checked.
  const busy = toasts.at(-1);
  assert.equal(busy.title, "Still skipping ahead...");
  assert.equal(busy.style, "animated");
  assert.ok(!busy.hidden);
  assert.equal(state.skips, 2);
  release();
  await act(async () => Promise.all([jumping, refused]));
  await settle();
  // Hidden once the first jump has landed, and the refused press never skipped.
  assert.ok(busy.hidden);
  assert.equal(state.skips, 2);
  assert.equal(state.current, uri("b"));
  assert.ok(!toasts.some((toast) => toast.title === "Failed to play"));
  await act(async () => renderer.unmount());
});

test("a jump to a song queued twice checks which copy it stopped on", async () => {
  resetStats();
  // b is queued twice and the second copy is picked.
  let state = player({ queue: ["a", "b", "c", "b", "d"] });
  let jump = await skipToQueueItem(uri("b"), 3, listedOf(state));
  assert.equal(await jump.landed, "reached");
  assert.deepEqual(state.queue, [uri("d")]);

  // The device drops 2 of the 4 skips, so the first copy plays. The URI matches, but d doesn't come next.
  resetStats();
  state = player({ queue: ["a", "b", "c", "b", "d"], dropSkips: [3, 4] });
  jump = await skipToQueueItem(uri("b"), 3, listedOf(state));
  assert.equal(await jump.landed, "short");
  assert.equal(state.current, uri("b"));
  assert.deepEqual(state.queue, [uri("c"), uri("b"), uri("d")]);
});

test("a jump fails when none of its skips went through", async () => {
  resetStats();
  const state = player({ failSkips: [1, 2, 3] });
  await assert.rejects(skipToQueueItem(uri("c"), 2), /Fixture network error/);
  assert.equal(state.current, uri("now"));
});

test("a song that left the queue is not played and nothing is skipped", async () => {
  resetStats();
  const state = player();
  await assert.rejects(skipToQueueItem(uri("gone"), 1), /no longer in the queue/);
  assert.equal(state.skips, 0);
});

for (const error of ["Premium required", "Restricted device"]) {
  test(`after "${error}" the skips go through the Spotify app, one at a time`, async () => {
    resetStats();
    const state = player({ nextError: `Player command failed: ${error}` });
    const scripts = [];
    let running = 0;
    let peakRunning = 0;
    // The Spotify app carries out the script's command.
    host.runSpotifyScript = async (type) => {
      scripts.push(type);
      peakRunning = Math.max(peakRunning, ++running);
      await tick();
      running--;
      if (type === SpotifyScriptType.NextTrack) state.current = state.queue.shift();
    };
    const { landed } = await skipToQueueItem(uri("c"), 2);
    assert.equal(await landed, "reached");
    assert.deepEqual(scripts, Array(3).fill(SpotifyScriptType.NextTrack));
    assert.equal(peakRunning, 1);
    assert.equal(state.current, uri("c"));
    assert.deepEqual(state.queue, [uri("d"), uri("e")]);
  });
}

test("Enter on a Queue item shows Playing before checking the song", async () => {
  resetStats();
  toasts.length = 0;
  const state = player();
  let release;
  state.gate = new Promise((resolve) => (release = resolve));
  let reloads = 0;
  const { renderer, primary } = await renderQueueItem("b", 1, () => reloads++);
  const action = primary.props.onAction();
  await settle();
  // The check is still waiting for Spotify, and Playing already shows.
  assert.equal(state.queueReads, 2);
  assert.equal(toasts.at(-1).title, "Playing");
  release();
  await act(async () => action);
  assert.equal(state.current, uri("b"));
  assert.deepEqual(state.queue, [uri("c"), uri("d"), uri("e")]);
  assert.deepEqual(state.played, []);
  // Once when the skips are sent and once after the check.
  assert.equal(reloads, 2);
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].title, "Playing");
  await act(async () => renderer.unmount());
});

test("Enter on the playing song pauses it, then resumes it without skipping or replacing the queue", async () => {
  resetStats();
  toasts.length = 0;
  const state = player();
  let renderer;
  await act(async () => {
    renderer = create(React.createElement(QueueCommand));
  });
  await settle();
  const nowPlaying = () => renderer.root.findAllByType("List.Section")[0].findAllByType("List.Item")[0];
  const primary = () => nowPlaying().findAllByType("Action")[0];

  assert.equal(primary().props.title, "Pause");
  await act(async () => primary().props.onAction());
  await settle();
  assert.equal(state.isPlaying, false);
  assert.equal(primary().props.title, "Play");
  assert.equal(equalizerIcon(nowPlaying()), "paused.png");
  assert.equal(toasts.at(-1).title, "Paused");

  await act(async () => primary().props.onAction());
  await settle();
  assert.equal(state.isPlaying, true);
  assert.equal(primary().props.title, "Pause");
  assert.equal(equalizerIcon(nowPlaying()), "playing.gif");
  assert.equal(toasts.at(-1).title, "Playing");
  // Resuming sends no song or context, so Spotify keeps the queue.
  assert.equal(state.played.length, 1);
  assert.equal(state.played[0].uris, undefined);
  assert.equal(state.played[0].context_uri, undefined);
  assert.equal(state.skips, 0);
  await act(async () => renderer.unmount());
});

async function openQueue() {
  let renderer;
  await act(async () => {
    renderer = create(React.createElement(QueueCommand));
  });
  await settle();
  const nowPlaying = () => renderer.root.findAllByType("List.Section")[0].findAllByType("List.Item")[0];
  return { renderer, nowPlaying, primary: () => nowPlaying().findAllByType("Action")[0] };
}

test("a quick Pause then Play is carried out in that order and ends up playing", async () => {
  resetStats();
  toasts.length = 0;
  // Pause is slow, so without ordering Play would reach Spotify first and the late pause would win.
  const state = player({ pauseDelayMs: 300 });
  const { renderer, nowPlaying, primary } = await openQueue();
  const pausing = primary().props.onAction();
  await settle();
  // The row flips right away, before Spotify has paused.
  assert.equal(primary().props.title, "Play");
  assert.equal(equalizerIcon(nowPlaying()), "paused.png");
  const playing = primary().props.onAction();
  await act(async () => Promise.all([pausing, playing]));
  await settle();
  assert.deepEqual(state.commands, ["pause", "play"]);
  assert.equal(state.isPlaying, true);
  assert.equal(primary().props.title, "Pause");
  assert.equal(equalizerIcon(nowPlaying()), "playing.gif");
  await act(async () => renderer.unmount());
});

const wait = (ms) => act(() => new Promise((r) => setTimeout(r, ms)));

test("Pause shows right away, survives a refresh while Spotify is slow, and goes back if it fails", async () => {
  resetStats();
  toasts.length = 0;
  const state = player();
  let release;
  state.pauseGate = new Promise((resolve) => (release = resolve));
  state.pauseError = "Fixture pause failure";
  const { renderer, nowPlaying, primary } = await openQueue();
  const pausing = primary().props.onAction();
  await settle();
  assert.equal(primary().props.title, "Play");
  assert.equal(equalizerIcon(nowPlaying()), "paused.png");
  // The 5-second refresh comes due while Spotify hasn't answered. It must not undo what the row shows.
  await wait(5200);
  await settle();
  assert.equal(primary().props.title, "Play");
  release();
  await act(async () => pausing);
  await settle();
  assert.equal(state.isPlaying, true);
  assert.equal(primary().props.title, "Pause");
  assert.equal(equalizerIcon(nowPlaying()), "playing.gif");
  assert.equal(toasts.at(-1).title, "Failed to pause");
  assert.equal(toasts.at(-1).style, "failure");
  assert.ok(!toasts.some((toast) => toast.title === "Paused"));
  await act(async () => renderer.unmount());
});

test("Pause fails when Spotify refuses it and keeps playing", async () => {
  resetStats();
  toasts.length = 0;
  const state = player();
  const { renderer, primary } = await openQueue();
  state.restrictAll = true;
  await act(async () => primary().props.onAction());
  await settle();
  assert.equal(state.isPlaying, true);
  assert.equal(primary().props.title, "Pause");
  assert.equal(toasts.at(-1).title, "Failed to pause");
  assert.ok(!toasts.some((toast) => toast.title === "Paused"));
  await act(async () => renderer.unmount());
});

test("Play fails when Spotify refuses it and the playback state can't be checked", async () => {
  resetStats();
  toasts.length = 0;
  const state = player({ isPlaying: false });
  const { renderer, primary } = await openQueue();
  assert.equal(primary().props.title, "Play");
  state.restrictAll = true;
  state.lookupFails = true;
  await act(async () => primary().props.onAction());
  await settle();
  assert.equal(state.isPlaying, false);
  assert.equal(toasts.at(-1).title, "Failed to play");
  assert.ok(!toasts.some((toast) => toast.title === "Playing"));
  await act(async () => renderer.unmount());
});

test("a pause stays shown when Spotify reports the old state for a moment", async () => {
  resetStats();
  toasts.length = 0;
  const state = player({ lag: 2 });
  const { renderer, nowPlaying, primary } = await openQueue();
  await act(async () => primary().props.onAction());
  await settle();
  assert.equal(state.isPlaying, false);
  assert.equal(primary().props.title, "Play");
  assert.equal(equalizerIcon(nowPlaying()), "paused.png");
  await act(async () => renderer.unmount());
});

test("Play on a song that started playing elsewhere succeeds instead of failing", async () => {
  resetStats();
  toasts.length = 0;
  const state = player({ isPlaying: false });
  const { renderer, primary } = await openQueue();
  assert.equal(primary().props.title, "Play");
  // Resumed in the Spotify app, so the list is out of date and Spotify refuses to play again. Spotify also reports
  // the old paused state for 2 more lookups.
  state.isPlaying = true;
  state.stale = 2;
  await act(async () => primary().props.onAction());
  await settle();
  assert.equal(state.played.length, 0);
  assert.equal(primary().props.title, "Pause");
  assert.deepEqual(
    toasts.map((toast) => toast.title),
    ["Playing"],
  );
  await act(async () => renderer.unmount());
});

test("a pause or new song from another app shows up while the list is open", async () => {
  resetStats();
  const state = player();
  const { renderer, nowPlaying, primary } = await openQueue();
  assert.equal(nowPlaying().props.title, uri("now"));
  state.isPlaying = false;
  state.current = state.queue.shift();
  await act(() => new Promise((r) => setTimeout(r, 5200)));
  await settle();
  assert.equal(primary().props.title, "Play");
  assert.equal(equalizerIcon(nowPlaying()), "paused.png");
  assert.equal(nowPlaying().props.title, uri("a"));
  await act(async () => renderer.unmount());
});

test("the list catches up when playback starts elsewhere, even after a reload comes back out of date", async () => {
  resetStats();
  const state = player({ current: null });
  const { renderer, nowPlaying } = await openQueue();
  const sections = () => renderer.root.findAllByType("List.Section").map((section) => section.props.title);
  assert.deepEqual(sections(), ["Next Up"]);
  // Playback starts on a in another app, and Spotify's queue still reports the old state once.
  state.staleQueue = state.snapshot();
  state.staleReads = 1;
  state.current = state.queue.shift();
  await wait(5200);
  await settle();
  assert.deepEqual(sections(), ["Next Up"]);
  // The next refresh still disagrees with the list, so it reloads again.
  await wait(5200);
  await settle();
  assert.deepEqual(sections(), ["Now Playing", "Next Up"]);
  assert.equal(nowPlaying().props.title, uri("a"));
  await act(async () => renderer.unmount());
});

test("queue rows keep their numbers as the queue moves up", () => {
  const ids = (list) => list.split("").map((id) => (id === "-" ? null : uri(id)));
  const first = renumberQueue(undefined, ids("nabcde"));
  assert.equal(first.base, 0);
  // Unchanged, so nothing moves.
  assert.equal(renumberQueue(first, ids("nabcde")).base, 0);
  // Jumped to b, and Spotify returned one more upcoming song.
  const jumped = renumberQueue(first, ids("bcdef"));
  assert.equal(jumped.base, 2);
  // A song queued twice doesn't confuse it: the smallest move that lines up wins.
  assert.equal(renumberQueue(renumberQueue(undefined, ids("naaab")), ids("aaabc")).base, 1);
  // Nothing was playing, then a started.
  assert.equal(renumberQueue(renumberQueue(undefined, ids("-abc")), ids("abcd")).base, 1);
  // A song added in another app breaks the line-up, so every entry gets a new number.
  assert.equal(renumberQueue(jumped, ids("bxcde")).base, 2 + 5);
});

async function openQueueWithCursor(state) {
  const opened = await openQueue();
  const list = () => opened.renderer.root.findAllByType("List")[0];
  const row = (id) => opened.renderer.root.findAllByType("List.Item").find((item) => item.props.title === uri(id));
  return {
    ...opened,
    row,
    cursor: () =>
      opened.renderer.root.findAllByType("List.Item").find((item) => item.props.id === list().props.selectedItemId)
        ?.props.title,
    select: (id) => act(async () => list().props.onSelectionChange(row(id).props.id)),
    selectedId: () => list().props.selectedItemId,
    play: (id) => row(id).findAllByType("Action")[0].props.onAction(),
    state,
  };
}

test("after a jump the cursor follows the picked song up to Now Playing", async () => {
  resetStats();
  const q = await openQueueWithCursor(player());
  assert.equal(q.cursor(), uri("now"));
  await q.select("c");
  assert.equal(q.cursor(), uri("c"));
  const before = q.selectedId();
  await act(async () => q.play("c"));
  await settle();
  assert.equal(q.nowPlaying().props.title, uri("c"));
  assert.equal(q.cursor(), uri("c"));
  // The row moved, so the selected ID changes and Raycast scrolls to it.
  assert.notEqual(q.selectedId(), before);
  await act(async () => q.renderer.unmount());
});

test("after a jump the cursor stays on a later song the user arrowed down to", async () => {
  resetStats();
  const state = player();
  let release;
  state.gate = new Promise((resolve) => (release = resolve));
  const q = await openQueueWithCursor(state);
  await q.select("b");
  const jumping = q.play("b");
  await settle();
  // While the list is still reloading, the user moves on to e.
  await q.select("e");
  const before = q.selectedId();
  release();
  await act(async () => jumping);
  await settle();
  assert.equal(q.nowPlaying().props.title, uri("b"));
  assert.equal(q.cursor(), uri("e"));
  assert.notEqual(q.selectedId(), before);
  await act(async () => q.renderer.unmount());
});

test("when the song under the cursor was skipped past, the cursor goes to Now Playing", async () => {
  resetStats();
  const q = await openQueueWithCursor(player());
  await q.select("a");
  await act(async () => q.play("c"));
  await settle();
  assert.equal(q.cursor(), uri("c"));
  // When Raycast reports no selection while the items change, the cursor stays where it was.
  await q.select("e");
  await act(async () => q.renderer.root.findAllByType("List")[0].props.onSelectionChange(null));
  assert.equal(q.cursor(), uri("e"));
  await act(async () => q.renderer.unmount());
});

test("a jump that passed the song is reported after Playing", async () => {
  resetStats();
  toasts.length = 0;
  const state = player({ skipBy: 2 });
  const { renderer, primary } = await renderQueueItem("b", 1, () => {});
  await act(async () => primary.props.onAction());
  assert.equal(state.current, uri("d"));
  // The song was passed, so nothing skips further.
  assert.equal(state.skips, 2);
  assert.equal(toasts[0].title, "Playing");
  assert.equal(toasts.at(-1).title, "Went past the song you picked");
  assert.equal(toasts.at(-1).style, "failure");
  await act(async () => renderer.unmount());
});

test("a jump to the second copy of a song still finds that copy after the queue moved on", async () => {
  resetStats();
  const state = player({ queue: ["a", "b", "c", "b", "d"] });
  const listed = listedOf(state);
  // The list loaded, then a started playing before Play was pressed on the second b.
  state.current = state.queue.shift();
  const { landed } = await skipToQueueItem(uri("b"), 3, listed);
  assert.equal(await landed, "reached");
  assert.equal(state.skips, 3);
  assert.equal(state.current, uri("b"));
  assert.deepEqual(state.queue, [uri("d")]);
});

test("a jump refuses to guess which copy when the queue changed some other way", async () => {
  resetStats();
  const state = player({ queue: ["a", "b", "c", "b", "d"] });
  const listed = listedOf(state);
  // Another app added x to the front of the queue, so the list can't be lined up with Spotify's.
  state.queue.unshift(uri("x"));
  await assert.rejects(skipToQueueItem(uri("b"), 3, listed), /queue changed/);
  assert.equal(state.skips, 0);
  // A song queued once is still found.
  const { landed } = await skipToQueueItem(uri("c"), 2, listed);
  assert.equal(await landed, "reached");
  assert.equal(state.current, uri("c"));
});

test("a jump to a repeated song keeps its turn while the device is slow to apply the skips", async () => {
  resetStats();
  // b is playing, then a, then b again. The second b is picked, and the device applies the skips 1.5 s late, so at
  // first the queue looks unchanged: a copy of b is playing, followed by the right songs for an earlier copy.
  const state = player({ current: "b", queue: ["a", "b"], applyAfterMs: 1500 });
  const { landed } = await skipToQueueItem(uri("b"), 1, listedOf(state));
  await new Promise((r) => setTimeout(r, 300));
  // Still checking, so another jump can't add its skips to these.
  await assert.rejects(skipToQueueItem(uri("b"), 1, listedOf(state)), /Still skipping ahead/);
  assert.notEqual(await landed, "short");
  assert.equal(state.skips, 2);
  assert.equal(state.current, uri("b"));
  assert.deepEqual(state.queue, []);
});

test("a jump that landed is not reported as short when a later copy comes into view", async () => {
  resetStats();
  toasts.length = 0;
  // Spotify shows 4 upcoming songs: a, b, c, b. The second b is picked. After the jump, d, b and x come into view,
  // and that b is a third copy, not a sign the jump stopped early.
  const state = player({ queue: ["a", "b", "c", "b", "d", "b", "x"] });
  state.window = 4;
  const { landed } = await skipToQueueItem(
    uri("b"),
    3,
    listedOf({ current: state.current, queue: state.queue.slice(0, 4) }),
  );
  assert.equal(await landed, "reached");
  assert.equal(state.current, uri("b"));
  assert.deepEqual(state.queue, [uri("d"), uri("b"), uri("x")]);
});

test("a jump that stopped on an earlier copy is reported, even when the next song matches", async () => {
  resetStats();
  // The second b is picked. With 2 of its 4 skips missed, the first b plays, also followed by c.
  let state = player({ queue: ["a", "b", "c", "b", "c", "d"], dropSkips: [3, 4] });
  let jump = await skipToQueueItem(uri("b"), 3, listedOf(state));
  assert.equal(await jump.landed, "short");
  assert.equal(state.current, uri("b"));

  // The picked copy is the last song, so the songs that would follow it were never in view. The first copy is
  // playing, but a correct jump could show the same songs, so it's unclear rather than reported.
  resetStats();
  state = player({ queue: ["a", "b", "c", "b"], dropSkips: [3, 4] });
  jump = await skipToQueueItem(uri("b"), 3, listedOf(state));
  assert.equal(await jump.landed, "unclear");
});

test("an unclear landing shows Playing and no warning", async () => {
  resetStats();
  toasts.length = 0;
  const state = player({ queue: ["a", "b", "c", "b"], dropSkips: [3, 4] });
  const { renderer } = await openQueue();
  // Play on the second b, the last row.
  const rows = renderer.root.findAllByType("List.Item").filter((item) => item.props.title === uri("b"));
  await act(async () => rows[1].findAllByType("Action")[0].props.onAction());
  await settle();
  assert.equal(state.skips, 4);
  assert.deepEqual(
    toasts.map((toast) => toast.title),
    ["Playing"],
  );
  await act(async () => renderer.unmount());
});

test("the list moves on when the same song plays twice in a row, and clears when playback ends", async () => {
  resetStats();
  const state = player({ queue: ["now", "a", "b"] });
  const { renderer, nowPlaying } = await openQueue();
  const upcoming = () =>
    renderer.root
      .findAllByType("List.Section")
      .find((section) => section.props.title === "Next Up")
      .findAllByType("List.Item")
      .map((item) => item.props.title);
  assert.deepEqual(upcoming(), [uri("now"), uri("a"), uri("b")]);
  // The song ends and its second copy starts from the beginning. The playing song looks the same.
  state.current = state.queue.shift();
  state.progress = 1000;
  await wait(5200);
  await settle();
  assert.deepEqual(upcoming(), [uri("a"), uri("b")]);
  assert.equal(nowPlaying().props.title, uri("now"));
  // Playback ends, and nothing is left playing or queued.
  state.current = undefined;
  state.queue = [];
  await wait(5200);
  await settle();
  assert.equal(renderer.root.findAllByType("List.Section").length, 0);
  await act(async () => renderer.unmount());
});
