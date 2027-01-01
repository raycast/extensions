const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

// Exercise the actual command modules with Raycast host calls replaced by spies.
// No browser mutations, network requests, or reads of the user's history occur.
function harness(platform = "win32", { live = false, skipped = 0, menuMatch = false, viewMode, appleResults } = {}) {
  const calls = { apple: [], shell: [], open: [], failures: [], sql: [], windows: [] };
  const cache = new Map();
  const pending = [];
  const fixture = path.resolve(root, "tests", "fixture-data");
  const profilePath = path.join(fixture, "Dia", "User Data", "Default");
  const extensionId = "a".repeat(32);
  const files = new Map([
    [
      path.join(fixture, "Dia", "User Data", "Local State"),
      JSON.stringify({ profile: { info_cache: { Default: { name: "Personal" } } } }),
    ],
    [path.join(profilePath, "History"), ""],
    [
      path.join(profilePath, "Preferences"),
      JSON.stringify({
        extensions: {
          settings: {
            [extensionId]: {
              path: `${extensionId}/1.0`,
              state: 1,
              manifest: { name: "Example", action: { default_popup: "popup.html" } },
            },
          },
        },
      }),
    ],
    [
      path.join(profilePath, "Bookmarks"),
      JSON.stringify({
        roots: {
          bookmark_bar: {
            id: "1",
            name: "Bar",
            type: "folder",
            children: [{ id: "2", name: "Example", type: "url", url: "https://example.com" }],
          },
        },
      }),
    ],
  ]);
  const readFile = async (file) => {
    if (!files.has(file)) throw Object.assign(new Error("Missing fixture"), { code: "ENOENT" });
    return files.get(file);
  };
  const components = (name) =>
    new Proxy(function () {}, { get: (_, key) => (key === "testName" ? name : components(`${name}.${String(key)}`)) });
  const jsx = (type, props) => ({ type, props });
  const react = {
    createElement: (type, props, ...children) => jsx(type, { ...props, children }),
    useState: (value) => [value, () => {}],
    useMemo: (fn) => fn(),
    useRef: (current) => ({ current }),
    useEffect: () => {},
  };
  const usePromise = (fn, args = [], options = {}) => {
    if (options.execute !== false)
      pending.push(
        Promise.resolve()
          .then(() => fn(...args))
          .catch((error) => {
            options.onError?.(error);
          }),
      );
    return { isLoading: false, revalidate: () => {}, mutate: () => {} };
  };
  const api = {
    ...Object.fromEntries(
      ["Action", "ActionPanel", "List", "Detail", "Icon", "Color", "Image", "Keyboard", "Toast"].map((key) => [
        key,
        components(key),
      ]),
    ),
    environment: { assetsPath: path.join(root, "assets") },
    getPreferenceValues: () => ({ searchEngine: "bing", defaultTabAction: "open" }),
    open: async (...args) => {
      calls.open.push(args);
    },
    closeMainWindow: async () => {},
    showToast: async (value) => {
      calls.failures.push(value);
    },
    Clipboard: { readText: async () => "https://example.com/clipboard" },
  };
  const utils = {
    useCachedPromise: usePromise,
    usePromise,
    useCachedState: (key, value) => [key === "view-mode" && viewMode ? viewMode : value, () => {}],
    useFetch: () => ({}),
    getFavicon: () => "favicon",
    showFailureToast: async (error) => {
      calls.failures.push(error);
    },
    runAppleScript: async (...args) => {
      calls.apple.push(args);
      return appleResults?.shift() ?? "[]";
    },
    executeSQL: async (file, query) => {
      calls.sql.push({ file, query });
      return [{ id: 1, url: "https://example.com", title: "Example", lastVisitedAt: "2026-11-16", lastVisitTime: 100 }];
    },
  };
  const tab = {
    windowId: "w1",
    tabId: "t1",
    title: "Example",
    url: "https://example.com",
    isPinned: false,
    isFocused: true,
    space: "Personal",
    isActiveSpace: true,
  };
  const windowsBackend = {
    runWindowsAutomation: async (operation, params) => {
      calls.windows.push({ operation, params });
      if (operation === "search-tabs") {
        const other = {
          ...tab,
          title: "Notes",
          url: "https://notes.test",
          tabId: "t2",
          space: "Work",
          isActiveSpace: false,
          isFocused: false,
        };
        return {
          tabs: [tab, other],
          skipped,
          spaces: { names: ["Personal", "Work"], activeByWindow: { w1: "Personal" } },
        };
      }
      if (operation === "open-extension") return menuMatch;
      if (operation === "tabs") return [tab];
      if (operation === "focused-tab") return tab;
      if (operation === "spaces") return { names: ["Personal"], activeByWindow: { w1: "Personal" } };
      if (operation === "read-tab") return { ...tab, text: "Example page", loading: false, truncated: false };
      return true;
    },
  };
  function load(relative) {
    let filename = path.isAbsolute(relative) ? relative : path.join(root, "src", relative);
    if (!path.extname(filename))
      filename = [filename + ".ts", filename + ".tsx", path.join(filename, "index.ts")].find(fs.existsSync);
    if (!filename) throw new Error(`Missing module: ${relative}`);
    if (!live && path.basename(filename) === "windows-automation.ts") return windowsBackend;
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };
    cache.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2023,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }).outputText;
    const mocks = {
      "@raycast/api": api,
      "@raycast/utils": utils,
      react,
      "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
      fs: { existsSync: (p) => files.has(p), promises: { readFile } },
      "fs/promises": { readFile },
      os: { homedir: () => fixture },
      child_process: {
        execFileSync: (...args) => {
          calls.shell.push(args);
          return "[]";
        },
      },
    };
    vm.runInNewContext(
      code,
      {
        module,
        exports: module.exports,
        Error,
        URL,
        console,
        Buffer,
        process: { platform, env: { LOCALAPPDATA: fixture, SystemRoot: process.env.SystemRoot } },
        setTimeout,
        clearTimeout,
        require: (name) =>
          live && name === "child_process"
            ? require(name)
            : name.startsWith(".")
              ? load(path.resolve(path.dirname(filename), name))
              : (mocks[name] ?? require(name)),
      },
      { filename },
    );
    return module.exports;
  }
  async function render(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const child of node) await render(child);
      return;
    }
    if (typeof node.type === "function" && !node.type.testName) return render(await node.type(node.props ?? {}));
    if (node.props) for (const value of Object.values(node.props)) await render(value);
  }
  async function flush() {
    for (let i = 0; i < pending.length; i++) await pending[i];
  }
  return { load, calls, render, flush, extensionId };
}

for (const command of manifest.commands) {
  test(`Windows command: ${command.name} never calls AppleScript or osascript`, async () => {
    const h = harness();
    const result = await h.load(command.name).default({ arguments: { url: "example.com" } });
    await h.render(result);
    await h.flush();
    assert.equal(h.calls.apple.length, 0);
    assert.equal(h.calls.shell.length, 0);
    if (command.name === "open-url") assert.equal(h.calls.open[0][1], "TheBrowserCompany.Dia_ttt1ap7aakyb4!Dia");
    if (command.name === "search-tabs")
      assert.deepEqual(
        h.calls.windows.map((call) => call.operation),
        ["search-tabs"],
      );
    if (command.name.startsWith("new-")) assert.equal(h.calls.windows[0].operation, command.name);
  });
}

for (const tool of manifest.tools) {
  test(`Windows tool: ${tool.name} routes correctly`, async () => {
    const h = harness();
    const invoke = () =>
      h.load(`tools/${tool.name}`).default({
        url: "example.com",
        tabId: tool.name === "close-tab" ? "t1" : undefined,
        query: "Example",
        space: tool.name === "switch-space" ? "Personal" : undefined,
      });
    {
      const result = await invoke();
      assert.ok(result);
      if (tool.name === "get-extensions") {
        assert.equal(result[0].profile, "Personal");
        assert.equal(result[0].availableInAllSpaces, false);
      }
      if (["open-url", "open-extension"].includes(tool.name))
        assert.equal(h.calls.open[0][1], "TheBrowserCompany.Dia_ttt1ap7aakyb4!Dia");
    }
    assert.equal(h.calls.apple.length, 0);
    assert.equal(h.calls.shell.length, 0);
    const operation = {
      "select-tab": "focus-tab",
      "close-tab": "close-tab",
      "get-tab-contents": "read-tab",
      "get-tabs": "search-tabs",
      "get-focused-tab": "focused-tab",
      "get-spaces": "spaces",
      "switch-space": "switch-space",
    }[tool.name];
    if (operation) assert.ok(h.calls.windows.some((call) => call.operation === operation));
  });
}

test("Windows explicit extension space requests fail before launching anything", async () => {
  for (const name of ["get-extensions", "open-extension"]) {
    const h = harness();
    await assert.rejects(
      () => h.load(`tools/${name}`).default({ query: "Example", space: "Work" }),
      /not supported.*Windows/,
    );
    assert.equal(h.calls.open.length, 0);
  }
});

test("macOS window and tab creation commands retain AppleScript routing", async () => {
  for (const name of ["new-window", "new-incognito-window", "new-tab"]) {
    const h = harness("darwin");
    await h.load(name).default({ arguments: {} });
    assert.equal(h.calls.apple.length, 1);
    assert.equal(h.calls.open.length, 0);
    assert.equal(h.calls.failures.length, 0);
  }
});

test("macOS new-tab maps Automation permission errors (-1743)", async () => {
  const rootDir = path.resolve(__dirname, "..");
  const fs = require("fs");
  const vm = require("vm");
  const ts = require("typescript");
  const cache = new Map();
  const failures = [];
  const api = {
    closeMainWindow: async () => {},
  };
  const utilsMock = {
    runAppleScript: async () => {
      throw new Error("execution error: Not authorized to send Apple events to Dia. (-1743)");
    },
    showFailureToast: async (error, options) => {
      failures.push({ error, options });
    },
    executeSQL: async () => [],
    useCachedPromise: () => ({}),
    usePromise: () => ({}),
  };
  function loadWithDeniedAutomation(relative) {
    let filename = path.isAbsolute(relative) ? relative : path.join(rootDir, "src", relative);
    if (!path.extname(filename))
      filename = [filename + ".ts", filename + ".tsx", path.join(filename, "index.ts")].find(fs.existsSync);
    if (cache.has(filename)) return cache.get(filename).exports;
    const mod = { exports: {} };
    cache.set(filename, mod);
    const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2023,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }).outputText;
    const mocks = {
      "@raycast/api": api,
      "@raycast/utils": utilsMock,
      react: { createElement: () => null },
    };
    vm.runInNewContext(
      code,
      {
        module: mod,
        exports: mod.exports,
        Error,
        URL,
        console,
        process: { platform: "darwin", env: {} },
        setTimeout,
        clearTimeout,
        require: (name) =>
          name.startsWith(".")
            ? loadWithDeniedAutomation(path.resolve(path.dirname(filename), name))
            : (mocks[name] ?? require(name)),
      },
      { filename },
    );
    return mod.exports;
  }

  await loadWithDeniedAutomation("new-tab").default();
  assert.equal(failures.length, 1);
  assert.match(failures[0].error.message, /Automation/);
  assert.equal(failures[0].options.title, "Could not open a new Dia tab");
});

test("Windows unified search visits other spaces only in Open Tabs", async () => {
  for (const viewMode of ["all", "open-tabs"]) {
    const h = harness("win32", { viewMode });
    await h.render(await h.load("search").default());
    await h.flush();
    assert.deepEqual(
      h.calls.windows.map((c) => c.operation),
      [viewMode === "all" ? "tabs" : "search-tabs"],
    );
  }
});

test("Windows tools resolve inactive tabs by space, URL and ID", async () => {
  const h = harness();
  const tabs = await h.load("tools/get-tabs").default({ space: " work ", query: "NOTES.TEST" });
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].isFocused, false);
  for (const [tool, operation] of [
    ["get-tab-contents", "read-tab"],
    ["select-tab", "focus-tab"],
    ["close-tab", "close-tab"],
  ]) {
    await h.load("tools/" + tool).default({ tabId: tabs[0].tabId });
    const call = h.calls.windows.at(-1);
    assert.equal(call.operation, operation);
    assert.equal(call.params.space, "Work");
    assert.equal(call.params.tabId, "t2");
  }
});

test("Windows partial scans block tab actions and focused lookup avoids scanning", async () => {
  const h = harness("win32", { skipped: 1 });
  const close = h.load("tools/close-tab");
  await assert.rejects(() => close.confirmation({ tabId: "t1" }), /every Dia window.*Nothing was closed/);
  await assert.rejects(() => close.default({ tabId: "t1" }), /every Dia window/);
  await assert.rejects(() => h.load("tools/select-tab").default({ query: "Notes" }), /every Dia window/);
  assert.equal((await close.default({})).closed, false);
  assert.deepEqual(
    h.calls.windows.map((c) => c.operation),
    ["search-tabs", "search-tabs", "search-tabs", "focused-tab"],
  );
});

// Opt in with DIA_LIVE_TEST=1. Visits spaces, never closes tabs or prints browsing data.
test(
  "live Windows Dia tools preserve the original space and resolve an inactive tab",
  { skip: process.env.DIA_LIVE_TEST !== "1" },
  async () => {
    const h = harness("win32", { live: true });
    const spaces = () => h.load("dia").getSpaces();
    const before = await spaces();
    const list = h.load("tools/get-tabs").default;
    const tabs = await list({});
    assert.ok(tabs.length > 0);
    const inactive = tabs.find((t) => !t.isActiveSpace && t.url) ?? tabs.find((t) => !t.isActiveSpace);
    assert.ok(inactive, "Open a tab in another space for this test");
    const filtered = await list({ space: inactive.space });
    assert.ok(filtered.every((t) => t.space === inactive.space && (t.isActiveSpace || !t.isFocused)));
    assert.ok(filtered.some((t) => t.tabId === inactive.tabId));
    const candidate = await h.load("find-tab").findTab({ tabId: inactive.tabId });
    assert.ok(candidate.space === inactive.space && candidate.title === inactive.title);
    const restored = async () => assert.deepEqual((await spaces()).activeByWindow, before.activeByWindow);
    await restored();

    // The optional action test brings Dia forward and reads at most one character.
    if (process.env.DIA_LIVE_ACTIONS === "1") {
      const original = tabs.find((t) => t.windowId === inactive.windowId && t.isFocused);
      assert.ok(original && inactive.url, "Load a readable page in the other space before testing actions");
      try {
        await h.load("tools/select-tab").default({ tabId: inactive.tabId });
        assert.ok((await h.load("dia").getFocusedTab()).tabId === inactive.tabId);
        await h.load("dia").focusTab(original);
        const page = await h.load("tools/get-tab-contents").default({ tabId: inactive.tabId, maxLength: 1 });
        assert.ok(page.tabId === inactive.tabId && page.text.length === 1 && page.url === inactive.url);
      } finally {
        await h.load("dia").focusTab(original);
      }
      await restored();
    }
  },
);

test("Windows New Window forwards the requested space", async () => {
  const h = harness();
  await h.load("new-window").default({ arguments: { profile: "Work" } });
  assert.equal(h.calls.windows[0].operation, "new-window");
  assert.equal(h.calls.windows[0].params.profile, "Work");
});

test("Windows native extension menu match prevents duplicate URL opening", async () => {
  const h = harness("win32", { menuMatch: true });
  const result = await h.load("tools/open-extension").default({ query: "Example" });
  assert.equal(result.openedVia, "menu");
  assert.equal(h.calls.open.length, 0);
  assert.equal(h.calls.windows.at(-1).params.name, "Example");
});

test("macOS New Window with a profile opens a plain window when Dia has no profile submenu", async () => {
  const h = harness("darwin", { appleResults: ["no-submenu"] });
  await h.load("new-window").default({ arguments: { profile: "Personal" } });
  assert.equal(h.calls.apple.length, 2);
  assert.match(h.calls.apple[0][0], /count of menus/);
  assert.match(h.calls.apple[1][0], /keystroke "n" using \{command down\}/);
  assert.equal(h.calls.failures.length, 0);
});

test("macOS New Window with a profile picks it from the submenu when there is one", async () => {
  const h = harness("darwin", { appleResults: ["ok"] });
  await h.load("new-window").default({ arguments: { profile: "Personal" } });
  assert.equal(h.calls.apple.length, 1);
  assert.match(h.calls.apple[0][0], /New Personal Window/);
  assert.equal(h.calls.failures.length, 0);
});
