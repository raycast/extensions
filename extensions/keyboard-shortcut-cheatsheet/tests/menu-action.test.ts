import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Exercise the script's scan → select → press contract without invoking a live app.
test("press only the original, still-enabled menu item in the active process", () => {
  const item = {
    AXRole: "AXMenuItem",
    AXTitle: "New Tab",
    AXMenuItemCmdChar: "T",
    AXMenuItemCmdModifiers: 0,
    AXEnabled: true,
  };
  const children = (...nodes: unknown[]) => ({ count: nodes.length, objectAtIndex: (i: number) => nodes[i] });
  const menu = { AXChildren: children({ AXRole: "AXMenuBarItem", AXTitle: "File", AXChildren: children(item) }) };
  const front = { processIdentifier: 42 };
  const apps = { count: 1, firstObject: { processIdentifier: 42 } };
  const presses: unknown[] = [];
  const identity = (x: unknown) => x;
  const run = runInNewContext(readFileSync("assets/read-menu-shortcuts.js", "utf8") + "\nrun", {
    ObjC: { import() {}, unwrap: identity },
    Ref: function () {
      return {};
    },
    $: Object.assign(identity, {
      AXIsProcessTrusted: () => true,
      NSRunningApplication: {
        runningApplicationsWithBundleIdentifier: () => apps,
      },
      NSWorkspace: { sharedWorkspace: { frontmostApplication: front } },
      AXUIElementCreateApplication: () => ({ AXMenuBar: menu }),
      AXUIElementCopyAttributeValue(node: Record<string, unknown>, key: string, ref: unknown[]) {
        ref[0] = node[key];
        return key in node ? 0 : -1;
      },
      AXUIElementPerformAction(node: unknown, action: string) {
        presses.push([node, action]);
        return 0;
      },
    }),
  });
  const [selected] = JSON.parse(run(["app"])).items;
  const press = () => JSON.parse(run(["app", JSON.stringify(selected)]));
  assert.deepEqual(press(), { ok: true });
  apps.count = 2;
  assert.match(JSON.parse(run(["app"])).error, /Multiple instances/);
  assert.match(press().error, /Multiple instances/);
  apps.count = 1;
  front.processIdentifier = 43;
  assert.match(press().error, /no longer active/);
  front.processIdentifier = 42;
  item.AXEnabled = false;
  assert.match(press().error, /not enabled/);
  item.AXEnabled = true;
  item.AXTitle = "Close Tab";
  assert.match(press().error, /menu changed/);
  assert.deepEqual(presses, [[item, "AXPress"]]);
});
