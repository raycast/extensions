import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { createFile, createExclusive } from "../../src/lib/filesystem/create";
import { renameNoReplace } from "../../src/lib/filesystem/transfer";
import { ensureConsent, getAiSettings, getCompleter } from "../../src/lib/intelligence/settings";
import type { Completer } from "../../src/lib/intelligence/providers";
import { classifyByRules, extractText, suggestFolders, suggestNames } from "../../src/lib/intelligence/smart";
import { audioBitrate, changeFrameRate, editAudioTags, mergeMedia, waveform } from "../../src/lib/media/kit";
import { runMediaOp } from "../../src/lib/media/presets";
import { readRenameMetadata } from "../../src/lib/media/rename-metadata";
import { MAKE_TEST_VIDEO } from "../../src/lib/media/scripts";
import { runJxa } from "../../src/lib/native/jxa";
import { createJournal, journalSpec } from "../../src/lib/operations/journal";
import { undoOperation } from "../../src/lib/operations/undo";
import { fingerprint } from "../../src/lib/filesystem/stat";
import { scanAll, walk } from "../../src/lib/scan/walk";
import { validateAdvancedQuery } from "../../src/lib/search/query";
import { inspectPrivacy } from "../../src/lib/security/inspect";
import { inspectSignature } from "../../src/lib/security/signature";
import { createMemoryStore, decodeDocument } from "../../src/lib/storage/versioned";
import { createAutomationStateStore, createAutomationStore } from "../../src/lib/workflows/automation";
import { fakeTrash, handlers, tempDir } from "../helpers";

const run = promisify(execFile);
const ctx = () => ({ handlers: handlers().handlers });

async function wav(path: string, seconds = 1) {
  const sr = 44100;
  const n = sr * seconds;
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 2, 40);
  await writeFile(path, b);
  return path;
}

describe("AI settings inside Raycast", () => {
  it("defaults to built-in rules and asks once before sending anything online", async () => {
    expect(getAiSettings()).toMatchObject({ provider: "rules", sendContents: false, ollamaModel: "llama3.2" });
    expect(getCompleter()).toBeUndefined();
    expect(await ensureConsent(undefined, true)).toBe(true);
    const local: Completer = { id: "ollama", label: "Ollama", remote: false, complete: async () => "{}" };
    expect(await ensureConsent(local, true)).toBe(true);
    const remote: Completer = { id: "openai", label: "Cloud", remote: true, complete: async () => "{}" };
    expect(await ensureConsent(remote, false)).toBe(true);
    expect(await ensureConsent(remote, false)).toBe(true);
  });
});

describe("smart features on more file types", () => {
  it("reads Word, RTF and image text, and classifies by contents", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "note.txt"), "Rental agreement between A and B");
    await run("/usr/bin/textutil", ["-convert", "rtf", join(dir, "note.txt"), "-output", join(dir, "note.rtf")]);
    expect(await extractText(join(dir, "note.rtf"))).toContain("Rental agreement");
    expect(await extractText(join(dir, "nope.png"), 100, false)).toBe("");
    expect(classifyByRules(join(dir, "x.bin"), "This contract is between parties").folder).toBe("Documents/Contracts");
    const folders = await suggestFolders([join(dir, "note.txt"), join(dir, "note.rtf")]);
    expect(folders.map((f) => f.folder)).toEqual(["Documents/Contracts", "Documents/Contracts"]);
    const names = await suggestNames([join(dir, "note.rtf")]);
    expect(names[0].name).toBe("Rental agreement between A and B.rtf");
  });
});

describe("media edge cases", () => {
  it(
    "reads rename metadata from images and audio, and runs video and audio presets",
    { timeout: 120_000 },
    async () => {
      const dir = await tempDir();
      const clip = join(dir, "clip.mov");
      await runJxa(MAKE_TEST_VIDEO, { output: clip, seconds: 2, fps: 10, width: 64, height: 48 });
      const tone = await wav(join(dir, "tone.wav"));
      await runJxa(
        `ObjC.import("AppKit"); function main(i) { const r = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, 30, 20, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0); r.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $()).writeToFileAtomically(i.out, false); return 1; }`,
        { out: join(dir, "p.png") },
      );
      const meta = await readRenameMetadata([clip, tone, join(dir, "p.png"), join(dir, "missing.mp3")]);
      expect(meta.get(join(dir, "p.png"))).toMatchObject({ width: "30", height: "20" });
      expect(meta.get(clip)).toMatchObject({ width: "64", height: "48", duration: "2s" });
      expect(meta.get(tone)?.duration).toBe("1s");
      expect(meta.has(join(dir, "missing.mp3"))).toBe(false);
      expect((await runMediaOp("video-frames", { count: 2 }, clip, ctx())).status).toBe("created");
      expect((await runMediaOp("audio-bitrate", { kbps: 96 }, tone, ctx())).status).toBe("created");
      expect((await runMediaOp("video-compress", {}, clip, ctx())).status).toBe("created");
      expect((await runMediaOp("image-no-location", {}, join(dir, "p.png"), ctx())).status).toBe("created");
      await expect(audioBitrate(join(dir, "p.png"), 96, ctx())).rejects.toThrow(/isn't audio/);
    },
  );

  it("explains what needs ffmpeg or an unsupported format", async () => {
    const dir = await tempDir();
    const tone = await wav(join(dir, "t.wav"));
    await expect(changeFrameRate(tone, 30, undefined, ctx())).rejects.toThrow(/ffmpeg/);
    await expect(waveform(tone, undefined, ctx())).rejects.toThrow(/ffmpeg/);
    await expect(mergeMedia([tone], "/usr/bin/true", ctx())).rejects.toThrow(/at least two/);
    await expect(editAudioTags(join(dir, "x.ogg"), {}, dir, "/usr/bin/true", {})).rejects.toThrow(/can't be written/);
    await expect(editAudioTags(tone, {}, dir, undefined, {})).rejects.toThrow(/ffmpeg/);
  });
});

describe("privacy and signatures on more formats", () => {
  it("inspects Word documents, audio and installer packages", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "memo.txt"), "Memo");
    await run("/usr/bin/textutil", ["-convert", "docx", join(dir, "memo.txt"), "-output", join(dir, "memo.docx")]);
    const docx = await inspectPrivacy(join(dir, "memo.docx"));
    expect(docx.path).toBe(join(dir, "memo.docx"));
    expect(Array.isArray(docx.findings)).toBe(true);
    expect((await inspectPrivacy(await wav(join(dir, "a.wav")))).findings).toEqual([]);
    await mkdir(join(dir, "root", "usr"), { recursive: true });
    await writeFile(join(dir, "root", "usr", "x"), "x");
    await run("/usr/bin/pkgbuild", [
      "--quiet",
      "--root",
      join(dir, "root"),
      "--identifier",
      "dev.filekit.test",
      "--version",
      "1",
      join(dir, "t.pkg"),
    ]);
    expect(await inspectSignature(join(dir, "t.pkg"))).toMatchObject({ signed: false });
  });
});

describe("storage validation", () => {
  it("keeps good history entries and drops broken ones", () => {
    const good = {
      id: "a",
      type: "create-file",
      label: "x",
      timestamp: 1,
      status: "completed",
      undoable: true,
      items: [],
      createdFolders: ["/ok", "relative", 4],
    };
    const decoded = decodeDocument(
      JSON.stringify({ version: 1, data: [good, { ...good, id: 5 }, { ...good, items: [{ path: 1 }] }] }),
      journalSpec,
    );
    expect(decoded).toEqual([{ ...good, createdFolders: ["/ok"] }]);
  });

  it("validates every saved search condition", () => {
    const q = validateAdvancedQuery({
      folders: ["/x"],
      match: "any",
      includeHidden: true,
      includeFolders: true,
      conditions: [
        { field: "name", op: "starts", value: "a" },
        { field: "name", op: "bogus", value: "a" },
        { field: "extension", values: ["PDF", "bad ext!"] },
        { field: "kind", values: ["Images", "Spaceships"] },
        { field: "size", op: "lt", bytes: 5 },
        { field: "size", op: "gt", bytes: -1 },
        { field: "created", op: "within", days: 3 },
        { field: "content", op: "regex", value: "x+" },
        { field: "path", op: "excludes", value: "node_modules" },
        { field: "tag", value: "Red" },
        { field: "checksum", value: "abc" },
        { field: "archive-entry", value: "readme" },
        { field: "unknown" },
      ],
    });
    expect(q?.conditions.map((c) => c.field)).toEqual([
      "name",
      "extension",
      "kind",
      "size",
      "created",
      "content",
      "path",
      "tag",
      "checksum",
      "archive-entry",
    ]);
    expect(q).toMatchObject({ match: "any", includeHidden: true, includeFolders: true });
  });

  it("stores automations and their state", async () => {
    const storage = createMemoryStore();
    await createAutomationStore(storage).write([
      { workflowId: "w", kind: "watch", folder: "/x", everyMinutes: 30, enabled: true, approved: false },
    ]);
    expect(await createAutomationStore(storage).read()).toHaveLength(1);
    await createAutomationStateStore(storage).write({ w: { lastRun: 5 } });
    expect(await createAutomationStateStore(storage).read()).toEqual({ w: { lastRun: 5 } });
  });
});

describe("safety core edge cases", () => {
  it("reports unreadable folders and stops when cancelled", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "locked"));
    await writeFile(join(dir, "locked", "x"), "x");
    await writeFile(join(dir, "a.txt"), "a");
    await symlink(join(dir, "nowhere"), join(dir, "dangling"));
    await chmod(join(dir, "locked"), 0o000);
    try {
      const { entries, stats } = await scanAll(dir);
      expect(entries.map((e) => e.name).sort()).toEqual(["a.txt", "dangling", "locked"]);
      if (process.getuid?.() !== 0) expect(stats.unreadable).toEqual([join(dir, "locked")]);
    } finally {
      await chmod(join(dir, "locked"), 0o755);
    }
    const controller = new AbortController();
    controller.abort();
    await expect(async () => {
      for await (const _ of walk(dir, { signal: controller.signal })) void _;
    }).rejects.toThrow(/Cancelled/);
  });

  it("never overwrites, even when a name is taken at the last moment", async () => {
    const dir = await tempDir();
    let calls = 0;
    const r = await createExclusive(
      dir,
      "f.txt",
      async (p) => {
        calls += 1;
        if (calls === 1) throw Object.assign(new Error("exists"), { code: "EEXIST" });
        await writeFile(p, "x", { flag: "wx" });
      },
      handlers().handlers,
      false,
    );
    expect(r).toMatchObject({ status: "created", path: join(dir, "f 2.txt") });
    await expect(
      createExclusive(
        dir,
        "g.txt",
        async () => {
          throw Object.assign(new Error("exists"), { code: "EEXIST" });
        },
        { ...handlers().handlers, maxAttempts: 3 },
        false,
      ),
    ).rejects.toThrow(/free name/);
    await expect(
      createExclusive(
        dir,
        "h.txt",
        async () => {
          throw Object.assign(new Error("denied"), { code: "EACCES" });
        },
        handlers().handlers,
        false,
      ),
    ).rejects.toThrow();
    await expect(createFile({ dir: join(dir, "missing"), name: "x.txt" }, handlers().handlers)).rejects.toThrow();
  });

  it("moves folders with their contents and refuses to replace", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "src", "deep"), { recursive: true });
    await writeFile(join(dir, "src", "deep", "f"), "1");
    await renameNoReplace(join(dir, "src"), join(dir, "dst"));
    expect(await readFile(join(dir, "dst", "deep", "f"), "utf8")).toBe("1");
    await writeFile(join(dir, "a"), "a");
    await writeFile(join(dir, "b"), "b");
    await expect(renameNoReplace(join(dir, "a"), join(dir, "b"))).rejects.toThrow();
    expect(await readFile(join(dir, "b"), "utf8")).toBe("b");
  });

  it("refuses to undo what changed and reports missing originals", async () => {
    const dir = await tempDir();
    const file = join(dir, "x.txt");
    await writeFile(file, "1");
    const journal = createJournal(createMemoryStore(), { enabled: true, maxEntries: 10 });
    const edit = (await journal.record({
      type: "edit",
      label: "e",
      items: [{ path: file, fingerprint: (await fingerprint(file))! }],
    }))!;
    expect((await undoOperation(edit, fakeTrash().trash)).summary).toMatch(/wasn't backed up/);
    const moved = (await journal.record({
      type: "move",
      label: "m",
      items: [{ path: file, fingerprint: (await fingerprint(file))! }],
    }))!;
    expect((await undoOperation(moved, fakeTrash().trash)).summary).toMatch(/original location/);
    await writeFile(file, "changed!");
    expect((await undoOperation(moved, fakeTrash().trash)).summary).toMatch(/changed/);
  });
});
