import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// DZG-912 review 12-03 C-F13: README and the Show Disk Growth description state behaviour this branch no longer has.
const root = join(import.meta.dirname, "..");
const readme = readFileSync(join(root, "README.md"), "utf8");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const src = (file: string) => readFileSync(join(root, "src", file), "utf8");

test("F13: the README names no key or list the code lacks", () => {
  // ⌘⇧O is gone (Free Disk lists no sources; Optimize in AI Conversations is ⌘⇧M).
  assert.doesNotMatch(readme, /⌘⇧O/);
  assert.doesNotMatch(readme, /listed by source/);
  // Free Memory: ↵ on an app chooses it; nothing quits a whole group.
  assert.doesNotMatch(readme, /↵ on Idle quits/);
  assert.match(src("mint-memory.tsx"), /const toggleTitle = isChosen \? "Leave Out" : "Choose";/);
  assert.match(src("mint-memory.tsx"), /title=\{toggleTitle\}/);
});

test("F13: growth is described by Free Disk's groups, in the README and in package.json", () => {
  const description = pkg.commands.find((command: { name: string }) => command.name === "mint-why").description;
  for (const text of [readme, description]) {
    assert.doesNotMatch(text, /by app, folder, category or AI tool|by app and folder, category or AI tool/);
  }
  assert.match(description, /Optimizable|Safe to clean|group/i);
  assert.match(readme, /Show Disk Growth\*\*: [^\n]*(groups|Safe to clean)/);
});

test("F13: every command the README lists exists, and AI Conversations says it optimizes", () => {
  for (const title of [
    "Mac Status",
    "Free Disk",
    "Get Back Space",
    "Free Memory",
    "Organize a Folder",
    "Show Disk Growth",
    "Uninstall App",
    "AI Agents",
    "AI Conversations",
    "Mint History",
  ]) {
    assert.ok(
      pkg.commands.some((command: { title: string }) => command.title === title),
      title,
    );
    assert.match(readme, new RegExp(`\\*\\*${title}\\*\\*`));
  }
  assert.match(readme, /AI Conversations\*\*: [^\n]*[Oo]ptimiz/);
});

test("12-03: after Install Mint the README says where Mint's setup is, never that Mint opens by itself", () => {
  // Since round 4 (`bced5058ed`) Raycast returns to the command and leaves Mint closed; Mac Status's first row, Finish
  // Setting Up Mint, opens it with one ↵ (Yukun, 2026-12-03: "Yes, use those", "Return to the command").
  assert.doesNotMatch(readme, /Mint then opens/);
  assert.match(readme, /Finish setting up Mint when it suits you: it's the first row in Mac Status, one ↵ away\./);
  assert.match(src("mint-status.tsx"), /title="Finish Setting Up Mint"/);
  assert.doesNotMatch(src("install-mint.ts"), /^\s*await openMint\(/m);
});
