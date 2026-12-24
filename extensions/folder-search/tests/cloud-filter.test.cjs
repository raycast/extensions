const assert = require("node:assert/strict");
const { test } = require("node:test");
const { EventEmitter } = require("node:events");
const { readFileSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const { createRequire } = require("node:module");
const ts = require("typescript");

const home = "/Users/synthetic";
const library = home + "/Library";
const path = (suffix) => home + "/" + suffix;
function load(file, mocks) {
  const filename = resolve(__dirname, "..", file);
  const localRequire = createRequire(filename);
  const module = { exports: {} };
  const source = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const sandboxRequire = (id) => (Object.hasOwn(mocks, id) ? mocks[id] : localRequire(id));
  new Function("require", "module", "exports", "__filename", "__dirname", source)(
    sandboxRequire,
    module,
    module.exports,
    filename,
    dirname(filename),
  );
  return module.exports;
}
const utils = load("src/utils.tsx", {
  "@raycast/api": { Cache: class {}, getPreferenceValues: () => ({}) },
  "./hooks/useFolderSearch": {},
  os: { homedir: () => home },
});
const parse = load("src/folder-query.ts", { "node:os": { homedir: () => home } });

function makeSearch(paths, { maxResults = 2, filterLibraryFolders = true, signal } = {}) {
  const controller = new AbortController();
  const search = load("src/search-spotlight.tsx", {
    "@raycast/api": { getPreferenceValues: () => ({ maxResults, filterLibraryFolders }) },
    "./utils": utils,
    "./folder-query": parse,
    "./libs/node-spotlight": () => {
      const events = new EventEmitter();
      queueMicrotask(() => {
        for (const path of paths) {
          if (controller.signal.aborted) {
            events.emit("error", Object.assign(new Error("aborted"), { name: "AbortError" }));
            return;
          }
          events.emit("data", { path });
        }
        events.emit("end");
      });
      return events;
    },
  });
  if (signal) controller.abort();
  return {
    run: (query = "test", scope = "user") => search.searchSpotlight(query, scope, { current: controller }),
    controller,
  };
}

test("Library filter preserves every File Provider and iCloud descendant", () => {
  for (const suffix of [
    "CloudStorage/SharePoint-team/test",
    "CloudStorage/OneDrive-Personal/test",
    "CloudStorage/OneDrive-Business/test",
    "CloudStorage/SynologyDrive-work/test",
    "CloudStorage/NewProvider/test",
    "Mobile Documents/com~apple~CloudDocs/test",
  ])
    assert.equal(utils.shouldShowPath(library + "/" + suffix, false), true, suffix);
});
test("Library and iCloud prefixes have component boundaries", () => {
  assert.equal(utils.shouldShowPath(path("Library-backup/test"), false), true);
  assert.equal(utils.shouldShowPath(path("Library/CloudStorage-old/test"), false), false);
  assert.equal(utils.shouldShowPath(path("Library/Mobile Documents/com~apple~CloudDocs-old/test"), false), false);
  assert.equal(utils.shouldShowPath(path("Library/Caches/test"), false), false);
  assert.equal(utils.shouldShowPath(path("Library/Caches/test"), true), true);
});
test("Library, exclusion and user scope filters run before result cap", async () => {
  const { run, controller } = makeSearch([
    path("Library/Caches/test"),
    "/Volumes/External/test",
    path("excluded/test"),
    path("Library/CloudStorage/SharePoint/test"),
    path("Documents/test"),
    path("Other/test"),
  ]);
  assert.deepEqual(
    (await run("test -path:" + path("excluded"))).map((x) => x.path),
    [path("Library/CloudStorage/SharePoint/test"), path("Documents/test")],
  );
  assert.equal(controller.signal.aborted, true);
});
test("Filter disabled admits Library results and all scope admits external volumes", async () => {
  const { run } = makeSearch([path("Library/Caches/test"), "/Volumes/External/test"], { filterLibraryFolders: false });
  assert.deepEqual(
    (await run("test", "all")).map((x) => x.path),
    [path("Library/Caches/test"), "/Volumes/External/test"],
  );
});
test("Abort before result resolves empty rather than stale results", async () => {
  const { run } = makeSearch([path("Documents/test")], { signal: true });
  assert.deepEqual(await run(), []);
});
test("Pinned scope remains independent of Library filter and Maximum Results", () => {
  const { useSearchResults } = load("src/hooks/useSearchResults.tsx", {
    react: {
      useState: (initial) => [initial, () => {}],
      useRef: (initial) => ({ current: initial }),
      useEffect: () => {},
      useCallback: (fn) => fn,
      useMemo: (fn) => fn(),
    },
    "@raycast/utils": {},
    "../utils": utils,
    "../folder-query": parse,
    "../search-spotlight": {
      searchSpotlight() {
        assert.fail("Pinned results must not query Spotlight");
      },
    },
  });
  const result = useSearchResults({
    initialText: "test -path:" + path("excluded"),
    searchScope: "pinned",
    pinnedResults: [
      { path: path("Library/Caches/test"), kMDItemFSName: "test" },
      { path: path("excluded/test"), kMDItemFSName: "test" },
      { path: path("Documents/test"), kMDItemFSName: "test" },
      { path: path("Other/test"), kMDItemFSName: "test" },
    ],
  });
  assert.deepEqual(
    result.results.map((x) => x.path),
    [path("Library/Caches/test"), path("Documents/test"), path("Other/test")],
  );
});
