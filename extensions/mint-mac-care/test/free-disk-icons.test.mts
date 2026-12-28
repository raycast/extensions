// Free Disk's row icons (2026-11-23, DZG-912): each row wears what the Disk page's drawer wears (its app, a folder, its
// file type), drawn once by macOS and kept. Yukun's words that day, pointing at the app's Safe to clean: "把那些文件具体都
// 列出来，就像截图三这种东西" (a tick, the app's icon or a folder, the name, the path, the size).
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  ICON_PIXELS,
  forgetIcons,
  iconKeyOf,
  loadIcons,
  ownerNames,
  renderIcons,
  type IconJob,
  type Probe,
} from "../src/free-disk-icons.ts";
import type { Entry } from "../src/mint-panes.ts";

const row = (title: string, path: string, agentSource?: string): Entry => ({
  id: title,
  ids: [title],
  title,
  path,
  bytes: 1,
  item: agentSource
    ? { id: title, label: title, path, sizeBytes: 1, defaultSelected: true, tier: "recommended", agentSource }
    : undefined,
});

test("a row wears its app when Mint names one, else its folder or its file type", () => {
  // The names in the app's Safe to clean on 2026-11-23, and its own table's.
  assert.deepEqual(ownerNames(row("Claude Desktop 代码缓存", "/x")), ["Claude"]);
  assert.deepEqual(ownerNames(row("Claude Code MCP 日志", "/x")), ["Claude"]);
  assert.deepEqual(ownerNames(row("Claude 分区 Cache", "/x")), ["Claude"]);
  assert.deepEqual(ownerNames(row("Claude分区", "/x")), ["Claude"]);
  assert.deepEqual(ownerNames(row("Codex 运行时缓存（~/.cache/codex-runtimes）", "/x")), ["Codex", "ChatGPT"]);
  assert.deepEqual(ownerNames(row("Xcode DerivedData", "/x")), ["Xcode"]);
  assert.equal(ownerNames(row("Claudette notes", "/x")), undefined);
  assert.equal(ownerNames(row("clang", "/x")), undefined);
  assert.equal(ownerNames(row("Homebrew", "/x")), undefined);
  // An agent's conversation wears its agent, whatever its title.
  assert.deepEqual(ownerNames(row("Fix the login form", "/x", "codex")), ["Codex", "ChatGPT"]);

  const installed = new Set(["Claude", "ChatGPT"]);
  const kinds: Record<string, "dir" | "file" | "none"> = {
    "/c/cache": "dir",
    "/d/movie.MOV": "file",
    "/d/README": "file",
    "/gone/folder": "none",
    "/gone/file.zip": "none",
  };
  const probe: Probe = {
    kind: (path) => kinds[path] ?? "none",
    app: (names) => names.map((name) => (installed.has(name) ? `/Applications/${name}.app` : undefined)).find(Boolean),
  };
  const key = (title: string, path: string, agent?: string) => iconKeyOf(row(title, path, agent), probe);
  assert.equal(key("Claude Desktop 代码缓存", "/c/cache"), "bundle:/Applications/Claude.app");
  // Codex is not installed here, ChatGPT is: the first installed name wins.
  assert.equal(key("Codex 运行时缓存", "/c/cache"), "bundle:/Applications/ChatGPT.app");
  // An app Mint names but that is not installed: the thing itself.
  assert.equal(key("Xcode DerivedData", "/c/cache"), "folder");
  // Inside an app bundle: that bundle's own icon.
  assert.equal(
    key("Old helper", "/Users/y/Applications/Tool.app/Contents/Resources/x"),
    "bundle:/Users/y/Applications/Tool.app",
  );
  assert.equal(key("Video", "/d/movie.MOV"), "type:mov");
  assert.equal(key("Readme", "/d/README"), "file");
  assert.equal(key("Gone", "/gone/folder"), "folder");
  assert.equal(key("Gone", "/gone/file.zip"), "type:zip");
});

test("each icon is drawn once: kept in memory, then on disk; one macOS cannot draw is not asked for again", async () => {
  forgetIcons();
  const dir = mkdtempSync(join(tmpdir(), "mint-row-icons-"));
  const asked: IconJob[][] = [];
  const render = async (jobs: IconJob[]) => {
    asked.push(jobs);
    for (const job of jobs) if (job.type !== "public.data") writeFileSync(job.out, Buffer.from(`png:${job.type}`));
  };
  const keys = ["folder", "type:mov", "folder", "file"];
  const first = await loadIcons(keys, dir, render);
  assert.equal(asked.length, 1, "one call for every icon not seen yet");
  assert.deepEqual(
    asked[0].map((job) => job.type),
    ["public.folder", "mov", "public.data"],
  );
  assert.deepEqual([...first.keys()].sort(), ["folder", "type:mov"]);
  assert.equal(first.get("folder"), `data:image/png;base64,${Buffer.from("png:public.folder").toString("base64")}`);
  // Again: from memory, and the one macOS could not draw is not asked for.
  await loadIcons(keys, dir, render);
  assert.equal(asked.length, 1);
  // A new command (memory empty): from disk, while each is fresh.
  forgetIcons();
  const again = await loadIcons(["folder", "type:mov"], dir, render);
  assert.equal(asked.length, 1);
  assert.equal(again.size, 2);
  // A week on, a folder's or a type's icon is drawn again (its look follows the Mac's settings).
  forgetIcons();
  const weekOn = Date.now() + 8 * 24 * 3_600_000;
  await loadIcons(["folder"], dir, render, weekOn);
  assert.equal(asked.length, 2);
  // An app's icon is drawn again once its bundle changes.
  forgetIcons();
  const bundle = mkdtempSync(join(tmpdir(), "Tool-")) + ".app";
  writeFileSync(bundle, "");
  const hourAgo = new Date(Date.now() - 3_600_000);
  utimesSync(bundle, hourAgo, hourAgo);
  const appKey = `bundle:${bundle}`;
  const drawApp = async (jobs: IconJob[]) => {
    asked.push(jobs);
    for (const job of jobs) writeFileSync(job.out, "png:app");
  };
  await loadIcons([appKey], dir, drawApp);
  assert.deepEqual(
    asked.at(-1)?.map((job) => job.file),
    [bundle],
  );
  forgetIcons();
  await loadIcons([appKey], dir, drawApp);
  assert.equal(asked.length, 3, "kept while the bundle is unchanged");
  // The app updates: its bundle is newer than the icon kept (which is set back an hour and a half here).
  const older = new Date(Date.now() - 5_400_000);
  for (const name of readdirSync(dir)) utimesSync(join(dir, name), older, older);
  const minuteAgo = new Date(Date.now() - 60_000);
  utimesSync(bundle, minuteAgo, minuteAgo);
  forgetIcons();
  await loadIcons([appKey], dir, drawApp);
  assert.equal(asked.length, 4, "drawn again after the bundle changed");
  // A render that fails outright leaves every row its glyph and asks no more.
  forgetIcons();
  const failing = async () => {
    asked.push([]);
    throw new Error("osascript failed");
  };
  const none = await loadIcons(["type:pdf"], dir, failing);
  assert.equal(none.has("type:pdf"), false);
  await loadIcons(["type:pdf"], dir, failing);
  assert.equal(asked.length, 5);
  forgetIcons();
});

test(
  "macOS draws a folder and a file type's icon as a 36 px PNG (this Mac's AppKit, one osascript)",
  { skip: process.platform !== "darwin" || !existsSync("/usr/bin/osascript") },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "mint-row-icons-real-"));
    const jobs: IconJob[] = [
      { out: join(dir, "folder.png"), type: "public.folder" },
      { out: join(dir, "mov.png"), type: "mov" },
    ];
    await renderIcons(jobs);
    for (const job of jobs) {
      const png = readFileSync(job.out);
      assert.equal(png.subarray(1, 4).toString("latin1"), "PNG", job.out);
      // IHDR: width and height, big-endian, at bytes 16 and 20.
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [ICON_PIXELS, ICON_PIXELS]);
      assert.ok(png.length > 300, `${job.type}: ${png.length} bytes, not an empty image`);
    }
  },
);
