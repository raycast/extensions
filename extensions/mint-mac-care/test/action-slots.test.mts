import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// Raycast gives a panel's second action ⌘↵ (⌘⇧↵ in a Form). It never deletes, moves, quits, changes a setting or
// asks Mint to act: that slot reads (Show in Finder, Open Mint, a list), and what changes something has its own key.
const src = join(import.meta.dirname, "..", "src");
const read = (file: string) => readFileSync(join(src, file), "utf8");

test("no action claims ⌘↵ for itself", () => {
  for (const file of readdirSync(src).filter((name) => name.endsWith(".tsx"))) {
    assert.doesNotMatch(read(file), /modifiers: \["cmd"\], key: "return"/, file);
  }
});

test("in each chooser and list that changes something, a read-only action comes before it", () => {
  // [file, the read-only action that takes the second slot, the action that must come after it]
  const panels: Array<[string, string, string]> = [
    ["mint-uninstall.tsx", "<Action.ShowInFinder path={item.path}", 'title="Move Chosen to Trash"'],
    // Free Disk's Choose Items… (2026-11-23): ↵ ticks, ⌘↵ shows in Finder, then ⌘⇧T ticks all. Its buckets' panels
    // put Open Mint second (`paneActions`, tested in free-disk-panes.test.mts).
    ["mint-scan.tsx", "<Action.ShowInFinder path={entry.path}", "title={allTitle}"],
    // Free Memory lists every app (2026-11-20): ↵ chooses, ⌘↵ shows it in Finder, the quit has ⌘⇧X.
    ["mint-memory.tsx", "<Action.ShowInFinder path={app.bundlePath}", "{quitAction}"],
    ["mint-conversations.tsx", "<Action.ShowInFinder path={archive.path}", "Optimize Archive…"],
    // AI Agents (2026-12-24): ↵ takes the tool's next step; ⌘↵ shows its folder; the look has ⌘⇧R. Its files: ↵ ticks,
    // ⌘↵ shows the file (or opens the Trash), and what deletes or moves has ⌃X.
    ["mint-agents.tsx", "{finder}", 'title="Look Again"'],
    ["agents-files.tsx", 'title="Open Trash"', "shortcut={Keyboard.Shortcut.Common.Remove}"],
    ["agents-files.tsx", "            finder\n", "shortcut={Keyboard.Shortcut.Common.Remove}"],
    // Mac Status (2026-11-12): each row opens its command, then Mint, before any Auto Care switch.
    ["mint-status.tsx", '<Action title="Open Mint"', "<DiskCareToggle"],
    ["mint-status.tsx", '<Action title="Open Free Memory"', "<MemoryCareActions"],
    ["mint-status.tsx", '<Action title="Open Mint"', "<FolderCareActions"],
    ["mint-organize.tsx", "<Action.ShowInFinder path={folder.path}", 'title="Change Template"'],
  ];
  for (const [file, reads, changes] of panels) {
    const text = read(file);
    const changeAt = text.indexOf(changes);
    assert.ok(changeAt > 0, `${file}: ${changes} not found`);
    const readAt = text.lastIndexOf(reads, changeAt);
    assert.ok(readAt > 0, `${file}: ${reads} must come before ${changes}`);
  }
});

test("an action in a panel's first two places declares no key of its own (Raycast shows ↵ and ⌘↵ there)", () => {
  // [file, where the action's element starts or its title]
  const firstTwo: Array<[string, string]> = [
    ["mint-uninstall.tsx", "<Action.ShowInFinder path={item.path}"],
    ["mint-scan.tsx", "<Action.ShowInFinder path={entry.path}"],
    ["mint-memory.tsx", "<Action.ShowInFinder path={app.bundlePath}"],
    ["mint-scan.tsx", "title={toggleTitle}"],
    ["mint-status.tsx", '<Action title="Open Mint"'],
    ["mint-organize.tsx", 'title="See Every File"'],
    ["mint-memory.tsx", "title={toggleTitle}"],
    ["mint-uninstall.tsx", 'title="Choose What to Remove"'],
    // History's own rows (the rows that can be put back take ⌘R third, as refreshKeyed).
    ["mint-history.tsx", '<Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />'],
    ["mint-actions.tsx", '<Action title="Refresh"'],
  ];
  for (const [file, marker] of firstTwo) {
    const text = read(file);
    const at = text.indexOf(marker);
    assert.ok(at > 0, `${file}: ${marker} not found`);
    const start = text.lastIndexOf("<Action", at);
    const ends = ["target=", "onAction=", "/>"].map((end) => text.indexOf(end, at)).filter((index) => index > 0);
    assert.doesNotMatch(text.slice(start, Math.min(...ends)), /shortcut=/, `${file}: ${marker}`);
  }
});

test("an action whose place depends on what the panel shows takes its key through ownKey", () => {
  assert.match(read("mint-actions.tsx"), /return before >= 2 \? shortcut : undefined;/);
  for (const file of ["mint-scan.tsx", "mint-memory.tsx", "mint-uninstall.tsx", "mint-organize.tsx"]) {
    assert.match(read(file), /shortcut=\{ownKey\(/, file);
  }
  // An optimize action has its own key, never one of Raycast's common shortcuts meant for another action.
  for (const file of readdirSync(src).filter((name) => name.endsWith(".tsx"))) {
    assert.doesNotMatch(read(file), /Keyboard\.Shortcut\.Common\.OpenWith/, file);
  }
});
