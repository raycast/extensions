// The README's shortcut table has to say what the actions really use.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { commonShortcuts, describeShortcut, shortcuts, viewNotesShortcuts } from "../src/lib/shortcuts";
import type { PlatformShortcut } from "../src/lib/shortcuts";

const readme = fs.readFileSync(path.join(process.cwd(), "README.md"), "utf8");

/** The rows of the first table after a heading, without the header and the separator. */
const tableAfter = (heading: string): string[][] => {
  const start = readme.indexOf(heading);
  assert.notEqual(start, -1, `README has no "${heading}"`);
  const lines = readme.slice(start).split("\n").slice(1);
  const first = lines.findIndex((line) => line.startsWith("|"));
  const rows: string[][] = [];
  for (const line of lines.slice(first)) {
    if (!line.startsWith("|")) {
      break;
    }
    rows.push(
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
  }
  return rows.slice(2);
};

test("the README lists every View Notes shortcut as it is defined", () => {
  assert.deepEqual(
    tableAfter("### View Notes"),
    viewNotesShortcuts.map(({ action, shortcut }) => [
      action,
      describeShortcut(shortcut, "macOS"),
      describeShortcut(shortcut, "Windows"),
    ]),
  );
});

test("no two actions share a shortcut", () => {
  for (const platform of ["macOS", "Windows"] as const) {
    const seen = new Map<string, string>();
    for (const { action, shortcut } of viewNotesShortcuts) {
      const keys = describeShortcut(shortcut, platform);
      assert.equal(seen.get(keys), undefined, `${action} and ${seen.get(keys)} both use ${keys} on ${platform}`);
      seen.set(keys, action);
    }
  }
});

// The screens cannot be rendered outside Raycast, so the action panel is read as text: every
// action that is given a shortcut, by its title, with the shortcut as the source spells it.
const shortcutsInPanel = (): [string, string][] => {
  const panel = fs.readFileSync(path.join(process.cwd(), "src", "components", "actions.tsx"), "utf8");
  const found: [string, string][] = [];
  for (const element of panel.split(/<Action(?:Panel\.Submenu)?\b/).slice(1)) {
    // A title is a text, or a choice between two texts of which the last is taken
    const title = element.match(/\btitle=(?:"([^"]+)"|\{[^}]*"([^"]+)"\s*\})/);
    const shortcut = element.match(/\bshortcut=\{([\w.]+)\}/);
    if (title && shortcut) {
      found.push([title[1] ?? title[2], shortcut[1]]);
    }
  }
  return found.sort();
};

const spelled = (shortcut: PlatformShortcut): string => {
  const common = Object.entries(commonShortcuts).find(([, value]) => value === shortcut);
  const own = Object.entries(shortcuts).find(([, value]) => value === shortcut);
  assert.ok(common ?? own, "a shortcut that is neither a common one nor one of Quick Notes' own");
  return common ? `Keyboard.Shortcut.Common.${common[0]}` : `shortcuts.${own?.[0]}`;
};

test("the actions of View Notes are given exactly the shortcuts that are listed", () => {
  const listed = viewNotesShortcuts.map(({ action, shortcut }): [string, string] => [
    // One action, titled by whether the note is pinned
    action === "Pin / Unpin Note" ? "Pin Note" : action,
    spelled(shortcut),
  ]);
  assert.deepEqual(shortcutsInPanel(), listed.sort());
});
