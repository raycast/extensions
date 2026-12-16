import { test } from "node:test";
import assert from "node:assert/strict";
import harness from "../../tests/harness.cjs";
const { React, host } = harness;
import { act, create } from "react-test-renderer";
import { createRequire } from "node:module";

const loadSource = createRequire(import.meta.url);
const widgetModule = loadSource("../widgets/now-playing-widget.tsx");
const SpotifyPlayerWidget = widgetModule.default;
const { REVALIDATION_LOADING_DELAY_MS } = widgetModule;

const tick = () => new Promise((r) => setImmediate(r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function flush() {
  for (let n = 0; n < 15; n++) await act(tick);
}

test("widget keeps empty state steady during quick playback polls and shows loading only if a refresh stalls", async (t) => {
  const prevInstalled = host.spotifyInstalled;
  const prevRunAppleScript = host.runAppleScript;
  const prevPlatformDescriptor = Object.getOwnPropertyDescriptor(process, "platform");
  const prevFetch = globalThis.fetch;
  Object.defineProperty(process, "platform", { value: "darwin", configurable: true });
  globalThis.fetch = async (url) => {
    throw new Error(`Unexpected network fetch during widget test: ${url}`);
  };
  host.spotifyInstalled = true;

  let nextResponse = () => Promise.resolve("null");
  let callCount = 0;
  const loadingHistory = [];

  host.runAppleScript = async () => {
    callCount++;
    return nextResponse(callCount);
  };

  let renderer;
  let originalSetInterval = globalThis.setInterval;
  let pollCallback;
  globalThis.setInterval = (fn, ms, ...args) => {
    if (ms === 2_000) {
      pollCallback = () => fn(...args);
      return 12345;
    }
    return originalSetInterval(fn, ms, ...args);
  };
  let originalClearInterval = globalThis.clearInterval;
  globalThis.clearInterval = (id) => {
    if (id === 12345) return;
    return originalClearInterval(id);
  };

  t.after(async () => {
    globalThis.setInterval = originalSetInterval;
    globalThis.clearInterval = originalClearInterval;
    globalThis.fetch = prevFetch;
    if (prevPlatformDescriptor) Object.defineProperty(process, "platform", prevPlatformDescriptor);
    host.spotifyInstalled = prevInstalled;
    host.runAppleScript = prevRunAppleScript;
    if (renderer) await act(async () => renderer.unmount());
  });

  // 1. Initial load stays isLoading=true while the first check is in flight, then settles to isLoading=false.
  let resolveInitial;
  nextResponse = () =>
    new Promise((resolve) => {
      resolveInitial = resolve;
    });

  await act(async () => {
    renderer = create(React.createElement(SpotifyPlayerWidget));
    await tick();
  });

  const mediaNode = () => renderer.root.findByType("Widget.Media");
  const emptyNode = () => renderer.root.findByType("Widget.EmptyState");

  assert.equal(mediaNode().props.isLoading, true);
  assert.equal(emptyNode().props.title, "Nothing playing");

  await act(async () => {
    resolveInitial("null");
    await tick();
  });
  await flush();

  assert.equal(mediaNode().props.isLoading, false);
  assert.equal(emptyNode().props.title, "Nothing playing");
  assert.equal(typeof pollCallback, "function");

  // 2. Subsequent quick poll (Spotify closed -> returns null in ~5ms) must never flip isLoading to true.
  loadingHistory.length = 0;
  let resolveQuick;
  nextResponse = () =>
    new Promise((resolve) => {
      resolveQuick = resolve;
    });

  await act(async () => {
    pollCallback();
    await tick();
  });
  loadingHistory.push(mediaNode().props.isLoading);

  await act(async () => {
    await sleep(20);
  });
  loadingHistory.push(mediaNode().props.isLoading);

  await act(async () => {
    resolveQuick("null");
    await tick();
  });
  await flush();
  loadingHistory.push(mediaNode().props.isLoading);

  assert.deepEqual(loadingHistory, [false, false, false]);
  assert.equal(emptyNode().props.title, "Nothing playing");
  assert.equal(emptyNode().props.subtitle, "Play something in Spotify");

  // 3. Subsequent slow poll (> REVALIDATION_LOADING_DELAY_MS) flips isLoading=true after the delay and clears on resolve.
  let resolveSlow;
  nextResponse = () =>
    new Promise((resolve) => {
      resolveSlow = resolve;
    });

  await act(async () => {
    pollCallback();
    await tick();
  });
  assert.equal(mediaNode().props.isLoading, false);

  await act(async () => {
    await sleep(REVALIDATION_LOADING_DELAY_MS + 50);
  });
  assert.equal(mediaNode().props.isLoading, true);

  await act(async () => {
    resolveSlow("null");
    await tick();
  });
  assert.equal(mediaNode().props.isLoading, false);
  await flush();
  assert.equal(mediaNode().props.isLoading, false);

  // 4. When Spotify starts playing on a quick poll, media updates smoothly without flashing loading.
  nextResponse = async () =>
    JSON.stringify({
      title: "Track One",
      artist: "Artist One",
      album: "Album One",
      duration: 180,
      elapsedTime: 12,
      playing: true,
      artworkUrl: "https://i.scdn.co/image/test-artwork",
    });

  await act(async () => {
    pollCallback();
    await tick();
  });
  assert.equal(mediaNode().props.isLoading, false);
  await flush();

  assert.equal(mediaNode().props.isLoading, false);
  assert.equal(mediaNode().props.media.title, "Track One");
  assert.equal(mediaNode().props.media.artist, "Artist One");
  assert.equal(mediaNode().props.media.isPlaying, true);
});
