const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const path = require("node:path");

function load(runner) {
  const mocks = {
    "@raycast/api": {},
    "@raycast/utils": {
      runAppleScript: async (script, options) => runner(script, options),
    },
  };
  const exports = {};
  const file = path.join(__dirname, "..", "src/utils/applescript-utils.ts");
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(js, {
    exports,
    require: (id) => (Object.hasOwn(mocks, id) ? mocks[id] : require(id)),
    console,
    setTimeout,
  });
  return exports;
}

function runFocusedScript(bundleId, { apps, frontmost, treeByPid, sleepCalls = [] }) {
  const { scriptFocusedWebAreaUrl } = load();
  const array = (values) => ({ count: values.length, objectAtIndex: (i) => values[i] });
  const roleReadsByPid = [];
  const $ = (v) => v;
  $.NSURL = function NSURL() {};
  $.NSRunningApplication = {
    runningApplicationsWithBundleIdentifier: () => array(apps),
  };
  $.NSWorkspace = {
    sharedWorkspace: { frontmostApplication: frontmost ?? null },
  };
  $.NSThread = {
    sleepForTimeInterval: (sec) => sleepCalls.push(sec),
  };
  $.AXUIElementCreateApplication = (pid) => {
    roleReadsByPid.push(pid);
    return treeByPid[pid];
  };
  $.AXUIElementCopyAttributeValue = (node, key, ref) => {
    if (!node || !node.attrs) return -25212;
    const val = typeof node.attrs === "function" ? node.attrs(key) : node.attrs[key];
    if (val === undefined) return -25212;
    ref[0] = Array.isArray(val) ? array(val) : val;
    return 0;
  };
  const result = vm.runInNewContext(scriptFocusedWebAreaUrl(bundleId), {
    $,
    Ref: () => [],
    ObjC: { import() {}, bindFunction() {}, unwrap: (v) => (v && typeof v === "object" && "__nsstring" in v ? v.__nsstring : v) },
  });
  return { result, roleReadsByPid, sleepCalls };
}

test("scriptFocusedWebAreaUrl escapes bundle IDs and queries AXRole", () => {
  const { scriptFocusedWebAreaUrl } = load();
  const script = scriptFocusedWebAreaUrl('com.pauldavis.crest"; evil();');
  assert.ok(script.includes('const bundleId = "com.pauldavis.crest\\"; evil();";'));
  assert.match(script, /attr\(app, "AXRole"\)/);
});

test("scriptFocusedWebAreaUrl reads AXURL from the frontmost Crest instance focused web area", () => {
  const { result, roleReadsByPid, sleepCalls } = runFocusedScript("com.pauldavis.crest", {
    apps: [{ processIdentifier: 100 }, { processIdentifier: 200 }],
    frontmost: { bundleIdentifier: "com.pauldavis.crest", processIdentifier: 200 },
    treeByPid: {
      100: { attrs: { AXRole: "AXApplication" } },
      200: {
        attrs: {
          AXRole: "AXApplication",
          AXFocusedUIElement: {
            attrs: {
              AXRole: "AXStaticText",
              AXParent: {
                attrs: { AXRole: "AXWebArea", AXURL: "https://crestbrowser.com/docs" },
              },
            },
          },
        },
      },
    },
  });
  assert.equal(result, "https://crestbrowser.com/docs");
  assert.deepEqual(roleReadsByPid, [200]);
  assert.deepEqual(sleepCalls, []);
});

test("scriptFocusedWebAreaUrl traverses deep SwiftUI nesting to find a lone AXWebArea", () => {
  let node = { attrs: { AXRole: "AXWebArea", AXURL: "https://example.org/deep" } };
  for (let i = 0; i < 16; i++) {
    node = { attrs: { AXRole: "AXGroup", AXChildren: [node] } };
  }
  const { result } = runFocusedScript("com.pauldavis.crest", {
    apps: [{ processIdentifier: 300 }],
    treeByPid: {
      300: {
        attrs: {
          AXRole: "AXApplication",
          AXFocusedWindow: node,
        },
      },
    },
  });
  assert.equal(result, "https://example.org/deep");
});

test("scriptFocusedWebAreaUrl picks the focused AXWebArea in a split view and retries when Chromium AX initializes lazily", () => {
  let windowReads = 0;
  const sleepCalls = [];
  const { result } = runFocusedScript("com.pauldavis.crest", {
    apps: [{ processIdentifier: 400 }],
    sleepCalls,
    treeByPid: {
      400: {
        attrs: (key) => {
          if (key === "AXRole") return "AXApplication";
          if (key === "AXFocusedWindow") {
            windowReads++;
            if (windowReads === 1) {
              return { attrs: { AXRole: "AXWindow", AXChildren: [] } };
            }
            return {
              attrs: {
                AXRole: "AXWindow",
                AXChildren: [
                  { attrs: { AXRole: "AXWebArea", AXFocused: false, AXURL: "https://left.example.com" } },
                  { attrs: { AXRole: "AXWebArea", AXFocused: true, AXURL: "https://right.example.com" } },
                ],
              },
            };
          }
          return undefined;
        },
      },
    },
  });
  assert.equal(result, "https://right.example.com");
  assert.deepEqual(sleepCalls, [0.025]);
});

test("scriptFocusedWebAreaUrl unwraps NSURL AXURL values via isKindOfClass and absoluteString", () => {
  const nsurl = {
    isKindOfClass: (cls) => cls && cls.name === "NSURL",
    absoluteString: { __nsstring: "https://crestbrowser.com/nsurl-test" },
  };
  const { result } = runFocusedScript("com.pauldavis.crest", {
    apps: [{ processIdentifier: 450 }],
    treeByPid: {
      450: {
        attrs: {
          AXRole: "AXApplication",
          AXFocusedUIElement: {
            attrs: { AXRole: "AXWebArea", AXURL: nsurl },
          },
        },
      },
    },
  });
  assert.equal(result, "https://crestbrowser.com/nsurl-test");
});

test("scriptFocusedWebAreaUrl ignores non-HTTP URLs without spinning extra retries", () => {
  const sleepCalls = [];
  const { result } = runFocusedScript("com.pauldavis.crest", {
    apps: [{ processIdentifier: 500 }],
    sleepCalls,
    treeByPid: {
      500: {
        attrs: {
          AXRole: "AXApplication",
          AXFocusedUIElement: {
            attrs: { AXRole: "AXWebArea", AXURL: "crest://start" },
          },
        },
      },
    },
  });
  assert.equal(result, "");
  assert.deepEqual(sleepCalls, []);
});

test("getCrestFocusedPageUrl validates HTTP URLs and handles errors cleanly", async () => {
  const { getCrestFocusedPageUrl } = load((script, options) => {
    assert.equal(options?.language, "JavaScript");
    assert.match(script, /com\.pauldavis\.crest/);
    return "  https://crestbrowser.com/download  \n";
  });
  assert.equal(await getCrestFocusedPageUrl(), "https://crestbrowser.com/download");

  const nonHttp = load(() => "crest://settings");
  assert.equal(await nonHttp.getCrestFocusedPageUrl(), "");

  const errored = load(() => {
    throw new Error("Accessibility denied");
  });
  assert.equal(await errored.getCrestFocusedPageUrl(), "");
});

test("scriptWindowTitle targets by bundle identifier when available", () => {
  const { scriptWindowTitle } = load();
  assert.match(
    scriptWindowTitle({ name: "Crest", bundleId: "com.pauldavis.crest", path: "/Applications/Crest.app" }),
    /1st process whose bundle identifier is "com\.pauldavis\.crest"/,
  );
  assert.match(
    scriptWindowTitle({ name: "Crest", path: "/Applications/Crest.app" }),
    /tell process "Crest"/,
  );
});

test("scriptFocusedWebAreaUrl compiles as valid JavaScript for osascript", { skip: process.platform !== "darwin" }, () => {
  const { scriptFocusedWebAreaUrl } = load();
  const { spawnSync } = require("node:child_process");
  const r = spawnSync(
    "/usr/bin/osascript",
    [
      "-l",
      "JavaScript",
      "-e",
      "new Function(" + JSON.stringify(scriptFocusedWebAreaUrl("com.pauldavis.crest")) + '); "parsed";',
    ],
    { encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stderr);
});
