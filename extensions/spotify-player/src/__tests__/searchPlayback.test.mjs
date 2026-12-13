import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { act, create } from "react-test-renderer";
import harness from "../../tests/harness.cjs";

const { React, api, fixture, track, resetStats, preferences, toasts, host } = harness;
const loadSource = createRequire(import.meta.url);
const { playSearchTrack, searchPlaybackFromPreference } = loadSource("../api/playSearchTrack.ts");
const { play } = loadSource("../api/play.ts");
const { PlayAction } = loadSource("../components/PlayAction.tsx");
const { TrackActionPanel } = loadSource("../components/TrackActionPanel.tsx");
const Search = loadSource("../search.tsx").default;
const tick = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  resetStats();
  toasts.length = 0;
  preferences.continueWithRecommendations = false;
  preferences.closeWindowOnAction = false;
});

function player() {
  const client = fixture();
  const requests = [];
  client.putMePlayerPlay = async (body, options) => requests.push({ body, options });
  client.getRecommendations = async () => ({ tracks: [track("next")] });
  return { client, requests };
}

async function mount(t, element) {
  let renderer;
  await act(async () => {
    renderer = create(element);
  });
  t.after(async () => act(async () => renderer.unmount()));
  for (let i = 0; i < 30; i++) await act(tick);
  return renderer;
}

const playAction = (renderer) => renderer.root.findAllByType("Action").find((action) => action.props.title === "Play");

for (const type of ["album", "playlist", "artist", "episode", "track"]) {
  for (const fails of [false, true]) {
    test(`a pending search lookup cannot replace a newer ${type} choice (lookup fails: ${fails})`, async (t) => {
      const { client, requests } = player();
      let release;
      client.getRecommendations = () =>
        new Promise((resolve, reject) => {
          release = () => (fails ? reject(new Error("Old lookup failed")) : resolve({ tracks: [track("next")] }));
        });
      const old = await mount(
        t,
        React.createElement(PlayAction, { id: "old", type: "track", searchPlayback: "recommendations" }),
      );
      let pending;
      await act(async () => {
        pending = playAction(old).props.onAction();
      });
      assert.equal(typeof release, "function");
      const newer = await mount(t, React.createElement(PlayAction, { id: "new", type }));
      await act(() => playAction(newer).props.onAction());
      await act(async () => {
        release();
        await pending;
      });
      assert.equal(requests.length, 1);
      assert.deepEqual(
        requests[0].body,
        type === "episode" || type === "track"
          ? { uris: [`spotify:${type}:new`] }
          : { context_uri: `spotify:${type}:new` },
      );
      assert.equal(toasts.length, 1, "the superseded action must not show a success or fallback toast");
    });
  }
}

for (const options of [{}, { uris: ["spotify:track:new"] }]) {
  test(`direct playback supersedes a pending search: ${JSON.stringify(options)}`, async () => {
    const { client, requests } = player();
    let release;
    client.getRecommendations = () => new Promise((resolve) => (release = resolve));
    const old = playSearchTrack("old", "recommendations");
    await play(options);
    release({ tracks: [track("next")] });
    assert.equal(await old, undefined);
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].body, options.uris ? { uris: options.uris } : { context_uri: undefined });
  });
}

test("an album selection cancels an earlier song's pending device recovery", async () => {
  const { client, requests } = player();
  let release;
  client.putMePlayerPlay = async (body) => {
    requests.push(body);
    if (body.uris) throw new Error("No active device found");
  };
  client.getMePlayerDevices = () => new Promise((resolve) => (release = resolve));
  const old = playSearchTrack("old", "recommendations");
  await tick();
  assert.equal(typeof release, "function");
  await play({ id: "new", type: "album" });
  release({ devices: [{ id: "desktop", is_active: true }] });
  assert.equal(await old, undefined);
  assert.deepEqual(requests, [
    { uris: ["spotify:track:old", "spotify:track:next"] },
    { context_uri: "spotify:album:new" },
  ]);
});

test("default search playback sends one song and does not request recommendations", async () => {
  const { client, requests } = player();
  let recommendationCalls = 0;
  client.getRecommendations = async () => {
    recommendationCalls++;
    return { tracks: [track("unexpected")] };
  };
  assert.deepEqual(await playSearchTrack("selected", "single"), {
    hasRecommendations: false,
    continuedWithAlbum: false,
  });
  assert.equal(recommendationCalls, 0);
  assert.deepEqual(
    requests.map(({ body }) => body),
    [{ uris: ["spotify:track:selected"] }],
  );
});

test("recommended playback seeds the selected song and sends selected first in one play request", async () => {
  const { client, requests } = player();
  client.getRecommendations = async (options) => {
    assert.equal(options.seedTracks, "selected");
    assert.equal(options.limit, 50);
    return { tracks: [track("one"), track("two")] };
  };
  assert.deepEqual(await playSearchTrack("selected", "recommendations"), {
    hasRecommendations: true,
    continuedWithAlbum: false,
  });
  assert.deepEqual(
    requests.map(({ body }) => body),
    [{ uris: ["spotify:track:selected", "spotify:track:one", "spotify:track:two"] }],
  );
});

test("recommendations exclude duplicates, missing URIs, local items and unplayable songs", async () => {
  const { client, requests } = player();
  client.getRecommendations = async () => ({
    tracks: [
      track("selected"),
      track("one"),
      track("one"),
      { ...track("blocked"), is_playable: false },
      { ...track("local"), is_local: true },
      { ...track("missing"), uri: undefined },
      { ...track("episode"), uri: "spotify:episode:episode" },
      track("two"),
    ],
  });
  await playSearchTrack("selected", "recommendations");
  assert.deepEqual(requests[0].body.uris, ["spotify:track:selected", "spotify:track:one", "spotify:track:two"]);
});

for (const response of [undefined, {}, { tracks: [] }, { tracks: [track("selected")] }]) {
  test(`empty recommendations fall back to selected song: ${JSON.stringify(response)}`, async () => {
    const { client, requests } = player();
    client.getRecommendations = async () => response;
    assert.deepEqual(await playSearchTrack("selected", "recommendations"), {
      hasRecommendations: false,
      continuedWithAlbum: false,
    });
    assert.deepEqual(
      requests.map(({ body }) => body),
      [{ uris: ["spotify:track:selected"] }],
    );
  });
}

test("recommendation access errors still play the selected song", async () => {
  const { client, requests } = player();
  client.getRecommendations = async () => {
    throw new Error("Forbidden");
  };
  assert.deepEqual(await playSearchTrack("selected", "recommendations"), {
    hasRecommendations: false,
    continuedWithAlbum: false,
  });
  assert.deepEqual(requests[0].body.uris, ["spotify:track:selected"]);
});

test("a late recommendation response never replaces a newer search selection", async () => {
  const { client, requests } = player();
  let release;
  client.getRecommendations = () => new Promise((resolve) => (release = resolve));
  const old = playSearchTrack("old", "recommendations");
  await playSearchTrack("new", "single");
  release({ tracks: [track("late")] });
  assert.equal(await old, undefined);
  assert.deepEqual(
    requests.map(({ body }) => body),
    [{ uris: ["spotify:track:new"] }],
  );
});

test("stalled recommendations time out, abort the request and never replace fallback playback later", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { client, requests } = player();
  let release;
  let signal;
  client.getRecommendations = (_, options) => {
    signal = options.signal;
    return new Promise((resolve) => (release = resolve));
  };
  const pending = playSearchTrack("selected", "recommendations");
  t.mock.timers.tick(4999);
  assert.equal(requests.length, 0);
  t.mock.timers.tick(1);
  assert.deepEqual(await pending, { hasRecommendations: false, continuedWithAlbum: false });
  assert.equal(signal.aborted, true);
  release({ tracks: [track("tooLate")] });
  await tick();
  assert.deepEqual(
    requests.map(({ body }) => body),
    [{ uris: ["spotify:track:selected"] }],
  );
});

test("a newer recommended selection wins even when the older lookup fails later", async () => {
  const { client, requests } = player();
  let reject;
  client.getRecommendations = ({ seedTracks }) =>
    seedTracks === "old" ? new Promise((_, fail) => (reject = fail)) : Promise.resolve({ tracks: [track("next")] });
  const old = playSearchTrack("old", "recommendations");
  await playSearchTrack("new", "recommendations");
  reject(new Error("Old lookup failed"));
  assert.equal(await old, undefined);
  assert.deepEqual(
    requests.map(({ body }) => body),
    [{ uris: ["spotify:track:new", "spotify:track:next"] }],
  );
});

test("playback errors propagate instead of retrying as single-track success", async () => {
  const { client } = player();
  let attempts = 0;
  client.putMePlayerPlay = async () => {
    attempts++;
    throw new Error("Restriction violated");
  };
  await assert.rejects(playSearchTrack("selected", "recommendations"), /Restriction violated/);
  assert.equal(attempts, 1);
});

for (const fails of [false, true]) {
  test(`a stalled playback request does not block a newer selection (old request fails: ${fails})`, async () => {
    const { client, requests } = player();
    let release;
    client.putMePlayerPlay = (body) => {
      requests.push(body);
      return body.uris[0] === "spotify:track:old"
        ? new Promise((resolve, reject) => (release = () => (fails ? reject(new Error("Old failure")) : resolve())))
        : Promise.resolve();
    };
    const old = playSearchTrack("old", "single");
    await tick();
    assert.equal(typeof release, "function");
    assert.deepEqual(await playSearchTrack("latest", "single"), {
      hasRecommendations: false,
      continuedWithAlbum: false,
    });
    assert.deepEqual(requests, [{ uris: ["spotify:track:old"] }, { uris: ["spotify:track:latest"] }]);
    release();
    assert.equal(await old, undefined);
    assert.deepEqual(requests, [{ uris: ["spotify:track:old"] }, { uris: ["spotify:track:latest"] }]);
  });
}

test("an obsolete device lookup cannot retry playback after a newer song starts", async () => {
  const { client, requests } = player();
  let release;
  client.putMePlayerPlay = async (body) => {
    requests.push(body);
    if (body.uris[0] === "spotify:track:old") throw new Error("No active device found");
  };
  client.getMePlayerDevices = () => new Promise((resolve) => (release = resolve));
  const old = playSearchTrack("old", "recommendations");
  await tick();
  assert.equal(typeof release, "function");
  await playSearchTrack("latest", "single");
  release({ devices: [{ id: "desktop", is_active: true }] });
  assert.equal(await old, undefined);
  assert.deepEqual(requests, [
    { uris: ["spotify:track:old", "spotify:track:next"] },
    { uris: ["spotify:track:latest"] },
  ]);
});

test("a superseded desktop launch does not start recovery playback when it finishes", async () => {
  const { client, requests } = player();
  host.spotifyInstalled = true;
  client.putMePlayerPlay = async (body) => {
    requests.push(body);
    if (body.uris[0] === "spotify:track:old") throw new Error("No active device found");
  };
  const scripts = [];
  let release;
  host.runSpotifyScript = (...args) => {
    scripts.push(args);
    return new Promise((resolve) => (release = resolve));
  };
  const old = playSearchTrack("old", "recommendations");
  await tick();
  assert.equal(typeof release, "function");
  await playSearchTrack("latest", "single");
  release();
  assert.equal(await old, undefined);
  assert.equal(scripts.length, 1);
  assert.deepEqual(requests, [
    { uris: ["spotify:track:old", "spotify:track:next"] },
    { uris: ["spotify:track:latest"] },
  ]);
});

test("a superseded device lookup inside a launch retry cannot submit an old song", async () => {
  const { client, requests } = player();
  host.spotifyInstalled = true;
  client.putMePlayerPlay = async (body) => {
    requests.push(body);
    if (body.uris[0] === "spotify:track:old") throw new Error("No active device found");
  };
  let deviceReads = 0;
  let release;
  client.getMePlayerDevices = () =>
    ++deviceReads === 1 ? Promise.resolve({ devices: [] }) : new Promise((resolve) => (release = resolve));
  const old = playSearchTrack("old", "recommendations");
  await tick();
  assert.equal(typeof release, "function");
  await playSearchTrack("latest", "single");
  release({ devices: [{ id: "desktop", is_active: true }] });
  assert.equal(await old, undefined);
  assert.deepEqual(requests, [
    { uris: ["spotify:track:old", "spotify:track:next"] },
    { uris: ["spotify:track:latest"] },
  ]);
});

test("multi-song device errors cannot silently resume an unrelated desktop queue", async () => {
  const { client } = player();
  host.spotifyInstalled = true;
  let scripts = 0;
  host.runSpotifyScript = async () => scripts++;
  client.getMePlayerDevices = async () => ({ devices: [{ id: "desktop", is_active: true }] });
  client.putMePlayerPlay = async () => {
    throw new Error("No active device found");
  };
  await assert.rejects(playSearchTrack("selected", "recommendations"), /No active device found/);
  assert.equal(scripts, 0);
});

test("single-song fallback retains desktop launch support", async () => {
  const { client } = player();
  client.getRecommendations = async () => ({ tracks: [] });
  client.putMePlayerPlay = async () => {
    throw new Error("No active device found");
  };
  host.spotifyInstalled = true;
  const launched = [];
  host.runSpotifyScript = async (...args) => launched.push(args);
  assert.deepEqual(await playSearchTrack("selected", "recommendations"), {
    hasRecommendations: false,
    continuedWithAlbum: false,
  });
  assert.equal(launched.length, 1);
  assert.equal(launched[0][2], "spotify:track:selected");
});

test("Search preference reaches Play in both All and Songs filters", async (t) => {
  const { requests } = player();
  preferences.continueWithRecommendations = true;
  // A short query avoids scheduling unrelated Recent Searches timers.
  const renderer = await mount(t, React.createElement(Search, { fallbackText: "abc" }));
  await act(() => playAction(renderer).props.onAction());
  assert.deepEqual(requests[0].body.uris, ["spotify:track:0", "spotify:track:next"]);
  await act(async () => renderer.root.findByType("List.Dropdown").props.onChange("tracks"));
  await act(() => playAction(renderer).props.onAction());
  assert.deepEqual(requests[1].body.uris, ["spotify:track:0", "spotify:track:next"]);
});

test("Search defaults to single-song playback when the preference is disabled", async (t) => {
  const { client, requests } = player();
  let recommendationCalls = 0;
  client.getRecommendations = async () => {
    recommendationCalls++;
    return { tracks: [track("unexpected")] };
  };
  const renderer = await mount(t, React.createElement(Search, { fallbackText: "abc" }));
  await act(() => playAction(renderer).props.onAction());
  assert.equal(recommendationCalls, 0);
  assert.deepEqual(requests[0].body.uris, ["spotify:track:0"]);
});

test("non-search track and album context playback do not request recommendations", async (t) => {
  const { client, requests } = player();
  preferences.continueWithRecommendations = true;
  let recommendationCalls = 0;
  client.getRecommendations = async () => {
    recommendationCalls++;
    return { tracks: [track("unexpected")] };
  };
  const panel = await mount(t, React.createElement(TrackActionPanel, { title: "Song", track: track("selected") }));
  await act(() => playAction(panel).props.onAction());
  const album = await mount(
    t,
    React.createElement(PlayAction, {
      id: "selected",
      type: "track",
      playingContext: "spotify:album:album",
      searchPlayback: "recommendations",
    }),
  );
  await act(() => playAction(album).props.onAction());
  assert.equal(recommendationCalls, 0);
  assert.deepEqual(
    requests.map(({ body }) => body),
    [
      { uris: ["spotify:track:selected"] },
      { context_uri: "spotify:album:album", offset: { uri: "spotify:track:selected" } },
    ],
  );
});

test("Play reports single-song fallback to the user and invokes the completion callback", async (t) => {
  const { client } = player();
  client.getRecommendations = async () => ({ tracks: [] });
  let completed = 0;
  const renderer = await mount(
    t,
    React.createElement(PlayAction, {
      id: "selected",
      type: "track",
      searchPlayback: "recommendations",
      onPlay: () => completed++,
    }),
  );
  await act(() => playAction(renderer).props.onAction());
  assert.equal(completed, 1);
  assert.match(toasts.at(-1).message, /song only.*recommendations are unavailable/);
});

test("close-window mode reports recommendation fallback through the HUD", async (t) => {
  const { client } = player();
  client.getRecommendations = async () => ({ tracks: [] });
  preferences.closeWindowOnAction = true;
  const messages = [];
  const oldHUD = api.showHUD;
  api.showHUD = async (message) => messages.push(message);
  t.after(() => (api.showHUD = oldHUD));
  const renderer = await mount(
    t,
    React.createElement(PlayAction, { id: "selected", type: "track", searchPlayback: "recommendations" }),
  );
  await act(() => playAction(renderer).props.onAction());
  assert.match(messages[0], /song only.*recommendations unavailable/);
});

test("Search continues with recommendations unless the preference is turned off", () => {
  assert.equal(searchPlaybackFromPreference(undefined), "recommendations");
  assert.equal(searchPlaybackFromPreference(true), "recommendations");
  assert.equal(searchPlaybackFromPreference(false), "single");
});

test("empty recommendations continue with the song's album", async () => {
  const { client, requests } = player();
  client.getRecommendations = async () => ({ tracks: [] });
  assert.deepEqual(await playSearchTrack("selected", "recommendations", "album1"), {
    hasRecommendations: false,
    continuedWithAlbum: true,
  });
  assert.deepEqual(requests[0].body, {
    context_uri: "spotify:album:album1",
    offset: { uri: "spotify:track:selected" },
  });
});

test("a recommendation error continues with the song's album", async () => {
  const { client, requests } = player();
  client.getRecommendations = async () => {
    throw new Error("Forbidden");
  };
  assert.deepEqual(await playSearchTrack("selected", "recommendations", "album1"), {
    hasRecommendations: false,
    continuedWithAlbum: true,
  });
  assert.equal(requests[0].body.context_uri, "spotify:album:album1");
});

test("recommendations win over album continuation", async () => {
  const { requests } = player();
  assert.deepEqual(await playSearchTrack("selected", "recommendations", "album1"), {
    hasRecommendations: true,
    continuedWithAlbum: false,
  });
  assert.deepEqual(requests[0].body.uris, ["spotify:track:selected", "spotify:track:next"]);
});

test("album continuation still starts the album after Spotify opens", async () => {
  const { client, requests } = player();
  let deviceCalls = 0;
  client.getRecommendations = async () => ({ tracks: [] });
  client.getMePlayerDevices = async () => {
    deviceCalls += 1;
    return deviceCalls === 1 ? { devices: [] } : { devices: [{ id: "desktop", is_active: true }] };
  };
  client.putMePlayerPlay = async (body) => {
    requests.push(body);
    if (requests.length === 1) throw new Error("No active device found");
  };
  host.spotifyInstalled = true;
  const scripts = [];
  host.runSpotifyScript = async (...args) => scripts.push(args);
  assert.deepEqual(await playSearchTrack("selected", "recommendations", "album1"), {
    hasRecommendations: false,
    continuedWithAlbum: true,
  });
  assert.equal(scripts.length, 1);
  assert.deepEqual(requests[1], {
    context_uri: "spotify:album:album1",
    offset: { uri: "spotify:track:selected" },
  });
});

test("single-song playback ignores an album id", async () => {
  const { requests } = player();
  assert.deepEqual(await playSearchTrack("selected", "single", "album1"), {
    hasRecommendations: false,
    continuedWithAlbum: false,
  });
  assert.deepEqual(requests[0].body, { uris: ["spotify:track:selected"] });
});

test("Play reports album continuation when recommendations are empty", async (t) => {
  const { client } = player();
  client.getRecommendations = async () => ({ tracks: [] });
  const renderer = await mount(
    t,
    React.createElement(PlayAction, {
      id: "selected",
      type: "track",
      albumId: "album1",
      searchPlayback: "recommendations",
    }),
  );
  await act(() => playAction(renderer).props.onAction());
  assert.match(toasts.at(-1).message, /rest of this album/);
});

test("Search with no stored preference plays recommendations", async (t) => {
  delete preferences.continueWithRecommendations;
  const { requests } = player();
  const renderer = await mount(t, React.createElement(Search, { fallbackText: "abc" }));
  await act(() => playAction(renderer).props.onAction());
  assert.deepEqual(requests[0].body.uris, ["spotify:track:0", "spotify:track:next"]);
});
