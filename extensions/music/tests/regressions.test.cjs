const assert = require("node:assert/strict");
const { readFileSync, existsSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

// Load the real TypeScript modules while replacing only the Raycast host APIs.
function loadSource(entry, runAppleScript = async () => "", moduleMocks = {}) {
  const cache = new Map();
  function load(filename) {
    const resolved = [filename, `${filename}.ts`, `${filename}.tsx`, path.join(filename, "index.ts")].find(
      (candidate) => /\.tsx?$/.test(candidate) && existsSync(candidate),
    );
    if (!resolved) throw new Error(`Cannot resolve ${filename}`);
    if (cache.has(resolved)) return cache.get(resolved).exports;
    const module = { exports: {} };
    cache.set(resolved, module);
    const code = ts.transpileModule(readFileSync(resolved, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2023,
        esModuleInterop: true,
        jsx: ts.JsxEmit.ReactJSX,
      },
      fileName: resolved,
    }).outputText;
    const localRequire = (id) => {
      if (id in moduleMocks) return moduleMocks[id];
      if (id === "@raycast/utils") return { runAppleScript };
      if (id === "@raycast/api") {
        return { environment: { isDevelopment: false }, getPreferenceValues: () => ({}) };
      }
      return id.startsWith(".") ? load(path.resolve(path.dirname(resolved), id)) : require(id);
    };
    new Function("require", "module", "exports", "fetch", code)(localRequire, module, module.exports, moduleMocks.fetch);
    return module.exports;
  }
  const loadEntry = (file) => load(path.resolve(__dirname, "..", file));
  return Array.isArray(entry) ? entry.map(loadEntry) : loadEntry(entry);
}

const row = (id, name, artist = "Artist", album = "Album") =>
  `id=${id}$BREAKname=${name}$BREAKartist=${artist}$BREAKalbum=${album}$BREAKduration=120`;

test("metadata keeps equals signs and empty output produces no phantom tracks", () => {
  const { parseResult } = loadSource("src/util/parser.ts");
  assert.deepEqual(parseResult()(" \n\n"), []);
  const tracks = parseResult()(`${row("1", "A=B=C")}\n\n`);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].name, "A=B=C");
});

test("search ranks title above artist above album and preserves fuzzy matches", () => {
  const { parseTrackSearchResults } = loadSource("src/util/search-tracks.ts");
  const raw = [
    row("album", "Other", "Other", "Hello"),
    row("artist", "Other", "Hello"),
    row("contains", "Say Hello"),
    row("prefix", "Hello World"),
    row("exact", "Héllo"),
    row("fuzzy1", "Hllo"),
    row("fuzzy2", "Hallo"),
  ].join("\n");
  assert.deepEqual(
    parseTrackSearchResults(raw, " HELLO ").map((track) => track.id),
    ["exact", "prefix", "contains", "artist", "album", "fuzzy1", "fuzzy2"],
  );
  assert.deepEqual(
    parseTrackSearchResults(raw, "").map((track) => track.id),
    ["album", "artist", "contains", "prefix", "exact", "fuzzy1", "fuzzy2"],
  );
});

test("the AI library search uses the same ranking and handles an empty library", async () => {
  let raw = `${row("artist", "Other", "Hello")}\n${row("title", "Hello")}`;
  const search = loadSource("src/tools/get-library-tracks.ts", async () => raw).default;
  const result = await search({ search: "Hello" });
  assert.deepEqual(
    result.right.map((track) => track.id),
    ["title", "artist"],
  );
  raw = "";
  assert.deepEqual(await search(), { _tag: "Right", right: [] });
});

test("AppleScript calls have an explicit timeout and normalize rejected values", async () => {
  const calls = [];
  const { runScript } = loadSource("src/util/apple-script.ts", async (...args) => {
    calls.push(args);
    throw "Music is unresponsive";
  });
  const result = await runScript("return 1")();
  assert.equal(calls[0][2].timeout, 10000);
  assert.equal(result._tag, "Left");
  assert.ok(result.left instanceof Error);
  assert.equal(result.left.shortMessage, "Music is unresponsive");
});

test("search and playlist names escape quotes, backslashes, and newlines", async () => {
  const scripts = [];
  const run = async (script) => {
    scripts.push(script);
    return "";
  };
  const tracks = loadSource("src/util/scripts/track.ts", run);
  const playlists = loadSource("src/util/scripts/playlists.ts", run);
  await tracks.search('A "quoted" \\ song\nname')();
  await playlists.play()('A "quoted" \\ playlist')();
  assert.ok(scripts[0].includes('for "A \\"quoted\\" \\\\ song name"'));
  assert.ok(scripts.at(-1).includes('playlist "A \\"quoted\\" \\\\ playlist"'));
});

test("toggle feedback uses the state returned by one bounded script", async () => {
  const scripts = [];
  let response = "true";
  const player = loadSource("src/util/scripts/player-controls.ts", async (script) => {
    scripts.push(script);
    return response;
  });
  assert.deepEqual(await player.shuffle.toggle(), { _tag: "Right", right: true });
  assert.equal(scripts.length, 1);
  assert.match(scripts[0], /repeat 20 times/);
  assert.match(scripts[0], /if shuffle enabled is targetState then return/);
  response = "false";
  assert.deepEqual(await player.repeat.toggle(), { _tag: "Right", right: false });
  response = "all";
  assert.deepEqual(await player.repeat.get(), { _tag: "Right", right: true });
});

test("volume hotkeys read and set volume in one time-limited Music call", async () => {
  const calls = [];
  const player = loadSource("src/util/scripts/player-controls.ts", async (...args) => {
    calls.push(args);
    return "75";
  });

  assert.deepEqual(await player.volume.increase(10)(), { _tag: "Right", right: 75 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][2].timeout, 5_000);
  assert.match(calls[0][0], /set nextVolume to \(sound volume\) \+ \(10\)/);
  assert.match(calls[0][0], /set sound volume to nextVolume/);

  await player.volume.decrease(5)();
  assert.equal(calls.length, 2);
  assert.match(calls[1][0], /set nextVolume to \(sound volume\) \+ \(-5\)/);
});

test("rewind and fast forward clamp the position inside one time-limited Music call", async () => {
  const calls = [];
  const player = loadSource("src/util/scripts/player-controls.ts", async (...args) => {
    calls.push(args);
    return "42.5";
  });

  assert.deepEqual(await player.position.rewind(15)(), { _tag: "Right", right: 42.5 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][2].timeout, 5_000);
  assert.match(calls[0][0], /if player state is stopped then error/);
  assert.match(calls[0][0], /set nextPosition to \(player position\) \+ \(-15\)/);
  assert.match(calls[0][0], /if nextPosition < 0 then set nextPosition to 0/);
  assert.match(calls[0][0], /if nextPosition > trackDuration then set nextPosition to trackDuration/);

  await player.position.fastForward(30)();
  assert.equal(calls.length, 2);
  assert.match(calls[1][0], /set nextPosition to \(player position\) \+ \(30\)/);
});

test("playlist insertion is bounded, escaped, and is not retried after a failure", async () => {
  const scripts = [];
  const currentTrack = loadSource("src/util/scripts/current-track.ts", async (script) => {
    scripts.push(script);
    throw new Error("Music rejected the playlist");
  });
  const result = await currentTrack.addToPlaylist('My "Playlist"')();
  assert.equal(result._tag, "Left");
  assert.equal(scripts.length, 1);
  assert.match(scripts[0], /repeat 20 times/);
  assert.doesNotMatch(scripts[0], /repeat while/);
  assert.ok(scripts[0].includes('playlist "My \\"Playlist\\""'));
  assert.match(scripts[0], /smart of targetPlaylist/);
});

test("adding to a smart Favorite Songs playlist favorites the track instead of duplicating it", async () => {
  const scripts = [];
  const currentTrack = loadSource(
    "src/util/scripts/current-track.ts",
    async (script) => {
      scripts.push(script);
      if (script.includes("get smart of playlist")) return "true";
      if (script.includes("get favorited of current track")) return "true";
      return "";
    },
    { "../get-macos-version": { getMacosVersion: async () => ({ major: 27, minor: 0, patch: 0 }) } },
  );

  assert.equal((await currentTrack.addToPlaylist("Favourite Songs")())._tag, "Right");
  assert.equal(scripts.length, 3);
  assert.ok(scripts.some((script) => script.includes("set favorited of current track to true")));
  assert.ok(scripts.every((script) => !script.includes("duplicate playingTrack")));
});

test("a regular playlist named Favorite Songs still receives a duplicate", async () => {
  const scripts = [];
  const currentTrack = loadSource("src/util/scripts/current-track.ts", async (script) => {
    scripts.push(script);
    return script.includes("get smart of playlist") ? "false" : "";
  });

  assert.equal((await currentTrack.addToPlaylist("Favorite Songs")())._tag, "Right");
  assert.equal(scripts.length, 2);
  assert.ok(scripts[1].includes("duplicate (item 1 of existingTracks) to targetPlaylist"));
});

test("subscription tracks are added to the library source before the playlist", async () => {
  const scripts = [];
  const currentTrack = loadSource("src/util/scripts/current-track.ts", async (script) => {
    scripts.push(script);
    return "";
  });

  assert.equal((await currentTrack.addToPlaylist("Road Trip")())._tag, "Right");
  assert.match(
    scripts[0],
    /duplicate playingTrack to library playlist 1\s+on error number -10006\s+duplicate playingTrack to source 1/,
  );
});

test("subprocess execution drains stdout and stderr concurrently", async () => {
  const { execute } = loadSource("src/util/exec.ts");
  const output = await execute(
    process.execPath,
    "-e",
    'process.stderr.write("x".repeat(256000)); process.stdout.write("done");',
  );
  assert.equal(output, "done");
});

test("subprocess errors and signal termination reject", async () => {
  const { execute } = loadSource("src/util/exec.ts");
  await assert.rejects(execute("/missing-music-test-executable"), /ENOENT/);
  await assert.rejects(execute(process.execPath, "-e", 'process.stderr.write("failure"); process.exit(3);'), /failure/);
  await assert.rejects(execute(process.execPath, "-e", 'process.kill(process.pid, "SIGTERM");'), { signal: "SIGTERM" });
});

test("a stuck subprocess is terminated and reaped at the deadline", { timeout: 15000 }, async () => {
  const { execute } = loadSource("src/util/exec.ts");
  await assert.rejects(
    execute(process.execPath, "-e", 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);'),
    {
      killed: true,
      signal: "SIGKILL",
    },
  );
});

test("playlist lists fetch each property in bulk so large libraries stay under the AppleScript timeout", async () => {
  // Asking Music for each property one playlist at a time costs ~6 Apple Events per playlist;
  // a library with ~190 playlists took ~20 s and hit the 10 s timeout, leaving the list blank.
  for (const [kind, playlists] of [
    ["user", "every user playlist"],
    ["all", "every  playlist"],
  ]) {
    let script = "";
    const { getPlaylists } = loadSource("src/util/scripts/playlists.ts", async (command) => {
      script = command;
      return "";
    });
    await getPlaylists(kind)();
    assert.doesNotMatch(script, /of selectedPlaylist/);
    for (const property of ["id", "name", "duration", "time", "class"]) {
      assert.ok(script.includes(`the ${property} of ${playlists}`), `${kind}: bulk ${property}`);
    }
  }
});

// Keep the production auth, request, cache, and feed code. Only replace host and HTTP boundaries.
function widgetHost() {
  const calls = [];
  const cache = new Map();
  const host = {
    tokens: { accessToken: "fixture", isExpired: () => false },
    response: { data: [] },
    status: 200,
  };
  const mocks = {
    "@raycast/api": {
      environment: { entryPointType: "widget" },
      Cache: class {
        get = (key) => cache.get(key);
        set = (key, value) => cache.set(key, value);
        remove = (key) => cache.delete(key);
        clear = () => cache.clear();
      },
      OAuth: {
        RedirectMethod: { Web: "web" },
        PKCEClient: class {
          async getTokens() {
            return host.tokens;
          }
          async authorizationRequest(request) {
            calls.push(request.endpoint);
            return { codeVerifier: "test", redirectURI: "https://example.com" };
          }
          async authorize() {
            return { authorizationCode: "test-code" };
          }
          async setTokens(tokens) {
            host.tokens = { accessToken: tokens.access_token, isExpired: () => false };
          }
        },
      },
      LocalStorage: {
        getItem: async () => JSON.stringify({ token: "test", expiresAtMs: Date.now() + 86_400_000 }),
        removeItem: async () => {},
      },
    },
    "@raycast/utils": { withAccessToken: () => undefined },
    fetch: async (url, init) => {
      const request = new Request(url, init);
      calls.push(request.url);
      if (request.url === "https://apple-music-oauth.raycast.com/token") {
        assert.equal(request.method, "POST");
        return Response.json({ access_token: "renewed" });
      }
      assert.equal(request.method, "GET");
      assert.equal(request.headers.get("Music-User-Token"), host.tokens.accessToken);
      if (request.url.endsWith("/storefront")) return Response.json({ data: [{ id: "us" }] });
      assert.ok(init.signal instanceof AbortSignal);
      host.onFeedRequest?.();
      return Response.json(await host.response, { status: host.status });
    },
  };
  // Separate module instances share Raycast's token store and disk cache.
  const openWidget = () => {
    const [{ loadWidgetFeed }, auth] = loadSource(
      ["src/util/widget-feed.ts", "src/util/apple-music-auth.tsx"],
      undefined,
      mocks,
    );
    return { loadWidgetFeed, auth };
  };
  return { host, calls, cache, openWidget, ...openWidget() };
}

test("widgets do not request data or authorize in the background without a valid session", async () => {
  const { host, calls, loadWidgetFeed } = widgetHost();
  host.tokens = undefined;
  assert.equal(await loadWidgetFeed("mixes"), null);
  host.tokens = { accessToken: "expired", isExpired: () => true };
  assert.equal(await loadWidgetFeed("songs"), null);
  assert.deepEqual(calls, []);
});

test("Made for You recognizes personal mixes in localized rooms and drops duplicate recommendations", async () => {
  const { host, calls, loadWidgetFeed } = widgetHost();
  const mix = {
    id: "pl.1",
    type: "playlists",
    attributes: {
      name: "Mix",
      playlistType: "personal-mix",
      artwork: { url: "https://example.com/{w}x{h}.jpg" },
      url: "https://music.apple.com/us/playlist/mix/pl.1",
      lastModifiedDate: new Date().toISOString(),
    },
  };
  const room = (data) => ({
    attributes: { title: { stringForDisplay: "为你制作" } },
    relationships: { contents: { data } },
  });
  host.response.data = [
    room([{ id: "other", type: "playlists", attributes: { playlistType: "editorial", name: "Pop" } }, mix]),
    room([mix]),
  ];
  assert.deepEqual(await loadWidgetFeed("mixes"), [
    {
      id: "playlist:pl.1",
      title: "Mix",
      subtitle: "Updated Today",
      artwork: "https://example.com/80x80.jpg",
      url: mix.attributes.url,
      target: "music://music.apple.com/us/playlist/mix/pl.1",
    },
  ]);
  assert.deepEqual(calls, ["https://api.music.apple.com/v1/me/recommendations"]);
  host.response.data = [];
  assert.equal((await loadWidgetFeed("mixes")).length, 1);
  assert.deepEqual(await loadWidgetFeed("mixes", true), []);
  assert.equal(calls.length, 2);
});

test("Recently Played keeps Apple's order, separates history types and supports library resources", async () => {
  const { host, calls, loadWidgetFeed } = widgetHost();
  host.response.data = [
    { type: "library-playlists", id: "p1", attributes: { name: "Road" } },
    { type: "albums", id: "2", attributes: { name: "Night", artistName: "A" } },
    { type: "stations", id: "ra.3", attributes: { name: "Radio" } },
    { type: "playlists", id: "2", attributes: { name: "Rock", curatorName: "Curator" } },
  ];
  const albums = await loadWidgetFeed("albums");
  assert.deepEqual(
    albums.map(({ id, subtitle }) => [id, subtitle]),
    [["playlist:p1", "Your Library"], ["album:2", "A"], ["playlist:2", "Curator"]],
  );
  assert.equal(albums[0].url, null);
  assert.equal(albums[0].target, "music://music.apple.com/search?term=Road");
  assert.equal(albums[1].target, "music://music.apple.com/search?term=Night%20A");
  assert.equal(albums[2].target, "music://music.apple.com/search?term=Rock");
  host.response.data = [
    { type: "songs", id: "3", attributes: { name: "Song", artistName: "B" } },
    { type: "library-songs", id: "i.4", attributes: { name: "Uploaded" } },
    { type: "songs", id: "3", attributes: { name: "Song" } },
  ];
  assert.deepEqual((await loadWidgetFeed("songs")).map((item) => item.id), ["song:3", "song:i.4"]);
  assert.deepEqual(await loadWidgetFeed("albums"), albums);
  assert.deepEqual(calls, [
    "https://api.music.apple.com/v1/me/recent/played?types=albums,library-albums,playlists,library-playlists&limit=10",
    "https://api.music.apple.com/v1/me/recent/played/tracks?types=songs,library-songs&limit=12",
  ]);
});

test("widgets distinguish an empty history, a rejected session and a throttled request without waiting on retries", async () => {
  const { host, calls, loadWidgetFeed } = widgetHost();
  assert.deepEqual(await loadWidgetFeed("songs"), []);
  host.status = 403;
  assert.equal(await loadWidgetFeed("songs", true), null);
  host.status = 429;
  await assert.rejects(loadWidgetFeed("songs", true), /429/);
  assert.equal(calls.length, 3);
});

test("an open widget reads only the active account's history from the shared cache", async () => {
  const { host, calls, cache, openWidget, loadWidgetFeed } = widgetHost();
  const other = openWidget();
  host.response.data = [{ type: "albums", id: "1", attributes: { name: "First account" } }];
  assert.equal((await loadWidgetFeed("albums"))[0].title, "First account");
  assert.equal((await other.loadWidgetFeed("albums"))[0].title, "First account");
  assert.equal(calls.length, 1);
  assert.ok(!JSON.stringify([...cache]).includes(host.tokens.accessToken));

  host.tokens = { accessToken: "different-token", isExpired: () => false };
  host.response.data = [{ type: "albums", id: "2", attributes: { name: "Second account" } }];
  assert.equal((await other.loadWidgetFeed("albums"))[0].title, "Second account");
  assert.equal((await loadWidgetFeed("albums"))[0].title, "Second account");
  assert.equal(calls.length, 2);
});

test("a late response after sign-in in another widget cannot display or overwrite the new history", async () => {
  const { host, loadWidgetFeed, openWidget } = widgetHost();
  const other = openWidget();
  const pending = Promise.withResolvers();
  const started = Promise.withResolvers();
  host.onFeedRequest = started.resolve;
  host.response = pending.promise;
  const previous = loadWidgetFeed("songs");
  await started.promise;
  await other.auth.signInToAppleMusic();
  host.response = { data: [{ type: "songs", id: "2", attributes: { name: "New history" } }] };
  const current = await other.loadWidgetFeed("songs");
  assert.equal(current[0].title, "New history");
  pending.resolve({ data: [{ type: "songs", id: "1", attributes: { name: "Old history" } }] });
  assert.equal(await previous, null);
  assert.deepEqual(await loadWidgetFeed("songs"), current);
});

for (const status of [401, 403]) {
  test(`a ${status} on refresh evicts previously cached history for subsequent renders`, async () => {
    const { host, calls, loadWidgetFeed } = widgetHost();
    host.response.data = [{ type: "songs", id: "1", attributes: { name: "Private" } }];
    assert.equal((await loadWidgetFeed("songs"))[0].title, "Private");
    host.status = status;
    assert.equal(await loadWidgetFeed("songs", true), null);
    assert.equal(await loadWidgetFeed("songs"), null);
    assert.equal(calls.length, 3);
  });
}

test("a mix without a link searches by title alone, even when it has an update label", async () => {
  const { host, loadWidgetFeed } = widgetHost();
  const mix = {
    id: "pl.1",
    type: "playlists",
    attributes: { name: "R&B Mix", playlistType: "personal-mix", lastModifiedDate: new Date().toISOString() },
  };
  host.response.data = [{ relationships: { contents: { data: [mix] } } }];
  const [item] = await loadWidgetFeed("mixes");
  assert.equal(item.subtitle, "Updated Today");
  assert.equal(item.target, "music://music.apple.com/search?term=R%26B%20Mix");
});

test("explicit widget sign-in starts OAuth after a feed denial even if storefront would accept the token", async () => {
  const { host, calls, loadWidgetFeed, auth } = widgetHost();
  await loadWidgetFeed("albums");
  host.status = 403;
  assert.equal(await loadWidgetFeed("mixes"), null);
  assert.equal(calls.length, 2);
  assert.equal(host.tokens.accessToken, "fixture");
  await auth.signInToAppleMusic();
  assert.deepEqual(calls.slice(2), [
    "https://apple-music-oauth.raycast.com/authorize",
    "https://apple-music-oauth.raycast.com/token",
  ]);
  assert.equal(host.tokens.accessToken, "renewed");
  host.status = 200;
  host.response.data = [{ type: "albums", id: "2", attributes: { name: "New account" } }];
  assert.equal((await loadWidgetFeed("albums"))[0].title, "New account");
});
