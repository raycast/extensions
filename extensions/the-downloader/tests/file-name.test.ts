import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_FILE_NAME,
  fileNameLine,
  fileNameOrDefault,
  forMedia,
  liveName,
  playlistName,
  plainName,
  readFileName,
  suffixedName,
} from "../src/lib/file-name";
import {
  buildVideoDownloadArgs,
  clipTemplateIn,
  coverFolderArgs,
  outputTemplateIn,
  playlistTemplateIn,
  removePartialDownloads,
  runVideoDownload,
  CleanupState,
  suffixedTemplateIn,
  cleanUpRun,
  discardCoverFolder,
  emptyCleanup,
  pausedCleanup,
} from "../src/lib/ytdlp";
import { PausedError } from "../src/lib/run";
import { liveTemplateIn } from "../src/lib/live";
import { clipSuffix } from "../src/lib/clip";
import { recordingParts } from "../src/lib/live-form";
import { pruneArchive } from "../src/lib/playlist-archive";
import { copiedToClipboard } from "./stubs/raycast-api";
import { copyMediaUrls } from "../src/lib/media-url-copy";

const read = (text: string) => {
  const r = readFileName(text);
  if (!r.ok) throw new Error(`unusable: ${r.reason}`);
  return r.fileName;
};

describe("the default template names files exactly as before", () => {
  // What each function returned before the preference existed (6fb0d5e56), byte for byte.
  const before = {
    plain: path.join("/out/100%% Legal", "%(title).180B (%(id)s).%(ext)s"),
    suffixed: path.join("/out/100%% Legal", "%(title).160B (%(id)s) [0-01-30 to 0-02-45] 100%%.%(ext)s"),
    playlist: path.join(
      "/out/100%% Legal",
      "%(playlist_title,playlist|Playlist).120B",
      "%(playlist_index)03d - %(title).170B (%(id)s).%(ext)s",
    ),
    live: path.join("/out/100%% Legal", "%(fulltitle,title).160B (%(id)s) 2026-12-20 05.02.07.%(ext)s"),
  };
  const folder = "/out/100% Legal";
  const at = new Date(2026, 11, 20, 5, 2, 7);
  const defaults = [
    undefined,
    DEFAULT_FILE_NAME,
    read("{title} ({id})"),
    read("  {TITLE} ({Id})  "),
    fileNameOrDefault(""),
    fileNameOrDefault("{nope}"),
    forMedia(DEFAULT_FILE_NAME, true),
    forMedia(undefined, false),
  ];

  it("plain, suffixed, playlist and live", () => {
    for (const fileName of defaults) {
      expect(outputTemplateIn(folder, fileName)).toBe(before.plain);
      expect(suffixedTemplateIn(folder, " [0-01-30 to 0-02-45] 100%", fileName)).toBe(before.suffixed);
      expect(playlistTemplateIn(folder, fileName)).toBe(before.playlist);
      expect(liveTemplateIn(folder, at, fileName)).toBe(before.live);
    }
    expect(outputTemplateIn(folder)).toBe(before.plain);
    expect(playlistTemplateIn(folder)).toBe(before.playlist);
    expect(liveTemplateIn(folder, at)).toBe(before.live);
    const clip = { start: 90, end: 165 };
    expect(clipTemplateIn("/out", clip)).toBe(path.join("/out", `%(title).160B (%(id)s)${clipSuffix(clip)}.%(ext)s`));
    expect(clipTemplateIn("/out", clip, DEFAULT_FILE_NAME)).toBe(clipTemplateIn("/out", clip));
    // A raw yt-dlp name still goes through untouched (the transcript's scratch names).
    expect(outputTemplateIn("/tmp/x", "%(id)s.%(ext)s")).toBe(path.join("/tmp/x", "%(id)s.%(ext)s"));
  });

  it("a recording with the default template", () => {
    const o = {
      url: "https://www.youtube.com/watch?v=a",
      folder,
      status: "live" as const,
      audio: false,
      container: "mp4",
      audioFormat: "mp3",
      ffmpegPath: "/bin/ffmpeg",
      startedAt: at,
    };
    expect(recordingParts(o).outputTemplate).toBe(before.live);
    expect(recordingParts({ ...o, audio: true, fileName: forMedia(DEFAULT_FILE_NAME, true) }).outputTemplate).toBe(
      before.live,
    );
    expect(recordingParts({ ...o, fileName: read("{title}") }).outputTemplate).toBe(
      path.join("/out/100%% Legal", "%(fulltitle,title).160B 2026-12-20 05.02.07.%(ext)s"),
    );
  });
});

describe("readFileName", () => {
  it("takes tokens in any case and keeps a lone brace as text", () => {
    expect(read("{Uploader} - {TITLE}").text).toBe("{uploader} - {title}");
    expect(read("{title} {").text).toBe("{title} {");
    expect(plainName(read("} {title}"))).toBe("} %(title).180B.%(ext)s");
  });

  it("refuses what can't be a template", () => {
    const reasons = (text: string) => {
      const r = readFileName(text);
      return r.ok ? undefined : r.reason;
    };
    expect(reasons("{title} {views}")).toMatch(/\{views\} isn't a token/);
    expect(reasons("{title} {}")).toMatch(/isn't a token/);
    expect(reasons("   ")).toMatch(/only spaces/);
    expect(reasons("My Video")).toMatch(/neither \{title\} nor \{id\}/);
    // Only tokens a site may not give: a video without them would be named `.mp4`, hidden, one name for all of them.
    for (const text of ["{date}", "{resolution}", "{uploader} {site}", "[{date}] {uploader}"]) {
      expect(reasons(text), text).toMatch(/neither \{title\} nor \{id\}/);
    }
    expect(readFileName("{id}").ok).toBe(true);
    expect(readFileName("{date} {title}").ok).toBe(true);
    expect(reasons("{uploader}/{title}")).toMatch(/\//);
    expect(reasons("..\\{title}")).toMatch(/\\/);
    expect(reasons(`${"x".repeat(170)} {title}`)).toMatch(/too long/);
    // A playlist's file always gets ` (id)` at the end as well: a template that leaves no room for it is refused.
    expect(reasons("{site} {uploader} {title} {title} {id}")).toMatch(/too long/);
    // Empty is the default, without a complaint.
    expect(readFileName("")).toEqual({ ok: true, fileName: DEFAULT_FILE_NAME });
    expect(readFileName(undefined)).toEqual({ ok: true, fileName: DEFAULT_FILE_NAME });
  });

  it("cleans the text: forbidden characters, control characters, a leading dot; % doubled for yt-dlp", () => {
    const fileName = read('..  .{title} <a>:"b"|?*\u0007 100% {id}');
    expect(fileName.text).toBe("{title} ab 100% {id}");
    expect(plainName(fileName)).toBe("%(title).167B ab 100%% %(id)s.%(ext)s");
    expect(plainName(read(".hidden {title}"))).toMatch(/^hidden %\(title\)/);
  });

  it("says in Check Tools what applies", () => {
    expect(fileNameLine(readFileName("{title}"))).toEqual({ value: "{title}" });
    expect(fileNameLine(readFileName("{title} {views}"))).toEqual({
      value: "{title} ({id})",
      unusable: { typed: "{title} {views}", reason: "{views} isn't a token" },
    });
  });
});

describe("a custom template", () => {
  it("renders every token, with missing ones and their separators leaving nothing", () => {
    expect(plainName(read("{uploader} - {title} [{date}]"))).toBe(
      "%(uploader,channel|).46B%(uploader,channel& - |)s%(title).138B%(upload_date>%Y-%m-%d& [{}]|)s.%(ext)s",
    );
    expect(plainName(read("{title} - {site} - {resolution} ({id})"))).toBe(
      "%(title).121B%(webpage_url_domain& - |)s%(webpage_url_domain|).40B%(height& - {}p|)s (%(id)s).%(ext)s",
    );
    // At the start, a bracket pair takes the separator after it.
    expect(plainName(read("[{date}] {title}"))).toBe("%(upload_date>%Y-%m-%d&[{}] |)s%(title).180B.%(ext)s");
  });

  it("cuts a long field's value apart from its separators, so they stay", () => {
    // One expression cut after the `&` replacement would lose ` - ` after a long uploader (`UUU…UMy Video`).
    expect(plainName(read("{uploader} - {title}"))).toMatch(/^%\(uploader,channel\|\)\.\d+B%\(uploader,channel& - \|\)s%\(title\)/);
    expect(plainName(read("{title} [{uploader}]"))).toMatch(
      /%\(uploader,channel& \[\|\)s%\(uploader,channel\|\)\.\d+B%\(uploader,channel&\]\|\)s\.%\(ext\)s$/,
    );
    expect(plainName(read("[{site}] {title}"))).toMatch(
      /^%\(webpage_url_domain&\[\|\)s%\(webpage_url_domain\|\)\.40B%\(webpage_url_domain&\] \|\)s%\(title\)/,
    );
  });

  it("leaves round brackets as text: yt-dlp can't take them in a field's expression", () => {
    expect(plainName(read("{title} ({uploader})"))).toMatch(/ \(%\(uploader,channel\|\)\.\d+B\)\.%\(ext\)s$/);
  });

  it("leaves {resolution} out of an audio file, with its separator", () => {
    const fileName = read("{title} {resolution} ({id})");
    expect(plainName(forMedia(fileName, false))).toContain("%(height& {}p|)s");
    expect(plainName(forMedia(fileName, true))).toBe("%(title).166B (%(id)s).%(ext)s");
  });

  it("keeps the playlist number, and always ends a playlist's name with ` (id)`, the shape its archive reads", () => {
    expect(playlistName(read("{title}"))).toBe("%(playlist_index)03d - %(title).158B (%(id)s).%(ext)s");
    // `{id}` at the start, in the middle or next to `_` / `-`: the id is still added at the end.
    expect(playlistName(read("{id} {title}"))).toBe("%(playlist_index)03d - %(id)s %(title).133B (%(id)s).%(ext)s");
    expect(playlistName(read("{title}_{id}"))).toBe("%(playlist_index)03d - %(title).133B_%(id)s (%(id)s).%(ext)s");
    expect(playlistName(read("{id}-{title}"))).toMatch(/^%\(playlist_index\)03d - %\(id\)s-%\(title\)\.\d+B \(%\(id\)s\)\.%\(ext\)s$/);
    expect(playlistName(read("{title} ({id}) x"))).toMatch(/\) x \(%\(id\)s\)\.%\(ext\)s$/);
    // Already that shape: not added twice.
    expect(playlistName(read("{uploader} - {title} ({id})"))).toMatch(/%\(title\)\.\d+B \(%\(id\)s\)\.%\(ext\)s$/);
    expect(playlistName(read("{uploader} - {title} ({id})"))).not.toMatch(/\(%\(id\)s\).*\(%\(id\)s\)/);
  });

  it("puts a clip's or a dub's suffix and a recording's start time last; a recording's title is fulltitle", () => {
    expect(suffixedName(read("{title}"), " [de]")).toBe("%(title).160B [de].%(ext)s");
    expect(liveName(read("{uploader} - {title}"), "2026-12-20 05.02.07")).toBe(
      "%(uploader,channel|).44B%(uploader,channel& - |)s%(fulltitle,title).133B 2026-12-20 05.02.07.%(ext)s",
    );
  });

  it("keeps every name's budget under 255 bytes with yt-dlp's additions", () => {
    // The bytes a name can take: each cut field's budget, the text between fields, and room for the uncut ones
    // (an id of 24 bytes, a date, a resolution, a playlist number of five digits) and for `.f137.webm.part-Frag12345.part`.
    const FIELD = /%\(([^()&|]*)(?:&([^|()]*))?\|?\)(?:\.(\d+)B|s|03d)/g;
    const UNCUT: Record<string, number> = { id: 24, ext: 4, playlist_index: 5, "upload_date>%Y-%m-%d": 10, height: 6 };
    // A cut field is its budget; a `&` text is its own bytes, and the field's where it holds `{}`; any other field
    // is the room kept for it.
    const bytesOf = (m: RegExpMatchArray) => {
      if (m[3]) return Number(m[3]);
      if (m[2] === undefined) return UNCUT[m[1]];
      return Buffer.byteLength(m[2].replace("{}", "")) + (m[2].includes("{}") ? UNCUT[m[1]] : 0);
    };
    const most = (name: string) =>
      [...name.matchAll(FIELD)].reduce((sum, m) => sum + bytesOf(m), 0) +
      Buffer.byteLength(name.replace(FIELD, "").replace(/%%/g, "%")) +
      26;
    for (const text of [
      "{uploader} - {title} [{date}]",
      "{title}",
      "{site} {uploader} {title} {id}",
      "{id}",
      "{id} - {title}",
      "[{site}] {uploader} - {title} {id}",
    ]) {
      const fileName = read(text);
      for (const name of [
        plainName(fileName),
        playlistName(fileName),
        suffixedName(fileName, " [0-01-30 to 0-02-45]"),
        liveName(fileName, "2026-12-20 05.02.07"),
      ]) {
        expect(most(name), name).toBeLessThan(255);
      }
    }
  });
});

describe("the playlist archive reads ids only from the end of a name", () => {
  const withArchive = (files: string[], ids: string[], check: (kept: string) => void) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "td-archive-"));
    try {
      const list = path.join(dir, "List");
      fs.mkdirSync(list);
      for (const file of files) fs.writeFileSync(path.join(list, file), "");
      const archive = path.join(dir, "archive.txt");
      fs.writeFileSync(archive, ids.map((id) => `youtube ${id}\r\n`).join(""));
      pruneArchive(archive, dir, "video");
      check(fs.readFileSync(archive, "utf8"));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };

  it("keeps the videos of names a template with {id} anywhere gives, since they end with ` (id)`", () => {
    // What `playlistName` gives for `{title}_{id}`, `{id}-{title}` and `{id} {title}`.
    const files = [
      "001 - My Video_dQw4w9WgXcQ (dQw4w9WgXcQ).mp4",
      "002 - aaaaaaaaaaa-Other (aaaaaaaaaaa).mkv",
      "003 - bbbbbbbbbbb Third (bbbbbbbbbbb).webm",
    ];
    withArchive(files, ["dQw4w9WgXcQ", "aaaaaaaaaaa", "bbbbbbbbbbb"], (kept) =>
      expect(kept).toBe("youtube dQw4w9WgXcQ\r\nyoutube aaaaaaaaaaa\r\nyoutube bbbbbbbbbbb\r\n"),
    );
  });

  it("drops a video whose id is only somewhere else in a name, a stream waiting for its merge, or a .part", () => {
    const files = [
      "001 - Song 123 remix (ccccccccccc).mp4",
      "002 - ddddddddddd - Other.mp4",
      "003 - T (eeeeeeeeeee).f137.mp4",
      "004 - T (fffffffffff).mp4.part",
    ];
    withArchive(files, ["123", "ddddddddddd", "eeeeeeeeeee", "fffffffffff", "ccccccccccc"], (kept) =>
      expect(kept).toBe("youtube ccccccccccc\n"),
    );
  });
});

describe("the cover of a download named by a template of the person's", () => {
  const folder = "/out/100% Legal";
  const base = {
    url: "https://e.com/v",
    format: "best#mp4",
    ffmpegPath: "/bin/ffmpeg",
    embedMetadata: true,
  };

  it("is fetched in a folder of its own, under a name of its own; the video's name is relative to that folder", () => {
    const outputTemplate = outputTemplateIn(folder, read("{title}"));
    const args = buildVideoDownloadArgs({ ...base, outputTemplate, customName: true });
    const own = coverFolderArgs({ ...base, outputTemplate }, "darwin")!;
    expect(own).toEqual([
      "-P",
      "home:/out/100% Legal",
      "-P",
      expect.stringMatching(/^temp:\.the-downloader-[0-9a-f]{12}$/),
      "-o",
      "%(title).180B.%(ext)s",
      "-o",
      expect.stringMatching(/^thumbnail:\.the-downloader-[0-9a-f]{12}\/%\(id\)s\.cover\.%\(ext\)s$/),
      "-o",
      "pl_thumbnail:",
    ]);
    expect(own[3].slice(5)).toBe(own[7].slice("thumbnail:".length).split("/")[0]);
    expect(args).toContain("--embed-thumbnail");
    expect(args).not.toContain(outputTemplate);
    expect(args.slice(args.indexOf("--ignore-config") + 1, args.indexOf("--ffmpeg-location"))).toEqual(own);
    // The same download gets the same folder, so a resumed one finds its `.part`; another gets another.
    expect(coverFolderArgs({ ...base, outputTemplate }, "darwin")).toEqual(own);
    expect(coverFolderArgs({ ...base, url: "https://e.com/w", outputTemplate }, "darwin")![3]).not.toBe(own[3]);
  });

  it("keeps a playlist's own folder in the relative name", () => {
    const own = coverFolderArgs({ ...base, outputTemplate: playlistTemplateIn(folder, read("{title}")) }, "darwin")!;
    expect(own[1]).toBe("home:/out/100% Legal");
    expect(own[5]).toBe("%(playlist_title,playlist|Playlist).120B/%(playlist_index)03d - %(title).158B (%(id)s).%(ext)s");
  });

  it("splits at backslashes on Windows", () => {
    const own = coverFolderArgs({ ...base, outputTemplate: "C:\\Users\\me\\it's\\%(title).180B.%(ext)s" }, "win32")!;
    expect(own[1]).toBe("home:C:\\Users\\me\\it's");
    expect(own[5]).toBe("%(title).180B.%(ext)s");
    expect(own[7]).toMatch(/^thumbnail:\.the-downloader-[0-9a-f]{12}\\%\(id\)s\.cover\.%\(ext\)s$/);
  });

  it("has no folder of its own where yt-dlp would read the download folder as another one", () => {
    const tmpl = (folder: string, sep = "/") => `${folder}${sep}%(title).180B.%(ext)s`;
    // yt-dlp expands `$VAR` (and on Windows `%VAR%`, up to a `'` only), a leading `~`, and strips whitespace.
    const posix = ["/", "/out/$HOME", "/out/a$b", "/out/x ", "/out/ x/y "];
    const windows = ["C:", "C:\\out\\100%% Legal", "C:\\it's\\100%% $$x", "C:\\out\\$HOME", "C:\\out ", "\\\\srv\\share"];
    for (const folder of posix) expect(coverFolderArgs({ ...base, outputTemplate: tmpl(folder) }, "darwin")).toBeUndefined();
    for (const folder of windows) {
      expect(coverFolderArgs({ ...base, outputTemplate: tmpl(folder, "\\") }, "win32")).toBeUndefined();
    }
    // A `%` is only Windows' to expand; a `~` only at the start.
    expect(coverFolderArgs({ ...base, outputTemplate: tmpl("/out/100%% x") }, "darwin")![1]).toBe("home:/out/100% x");
    expect(coverFolderArgs({ ...base, outputTemplate: tmpl("/out/a~b") }, "darwin")![1]).toBe("home:/out/a~b");
    // Whitespace inside the path is kept by yt-dlp; only the ends of the whole value are stripped.
    expect(coverFolderArgs({ ...base, outputTemplate: tmpl("/ out") }, "darwin")![1]).toBe("home:/ out");
    expect(coverFolderArgs({ ...base, outputTemplate: tmpl("D:\\a b\\c", "\\") }, "win32")![1]).toBe("home:D:\\a b\\c");
    // There the download is named as without a folder of its own, and has no cover.
    const outputTemplate = tmpl("/out/$HOME");
    const args = buildVideoDownloadArgs({ ...base, outputTemplate, customName: true });
    expect(args.slice(0, 3)).toEqual(["--ignore-config", "-o", outputTemplate]);
    expect(args).not.toContain("-P");
    expect(args).not.toContain("--embed-thumbnail");
    expect(args).toContain("--embed-metadata");
  });

  it("is not embedded where it can't have a folder of its own, and the default name is left as it always was", () => {
    const relative = buildVideoDownloadArgs({ ...base, outputTemplate: "%(title)s.%(ext)s", customName: true });
    expect(relative).not.toContain("--embed-thumbnail");
    expect(relative.slice(0, 3)).toEqual(["--ignore-config", "-o", "%(title)s.%(ext)s"]);
    const plain = outputTemplateIn(folder);
    const def = buildVideoDownloadArgs({ ...base, outputTemplate: plain });
    expect(def.slice(0, 3)).toEqual(["--ignore-config", "-o", plain]);
    expect(def).toContain("--embed-thumbnail");
    expect(def).not.toContain("-P");
    // No cover asked for (no Video: Metadata, or WebM): a custom name keeps its plain `-o`.
    const custom = outputTemplateIn(folder, read("{title}"));
    expect(buildVideoDownloadArgs({ ...base, embedMetadata: false, outputTemplate: custom, customName: true })).toContain(custom);
    expect(buildVideoDownloadArgs({ ...base, format: "best#webm", outputTemplate: custom, customName: true })).toContain(
      custom,
    );
  });

  it("shields no picture of the folder, and a stop removes the cover, the partial files and the folder", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "td-cover-"));
    const keys = ["FAKE_TOUCH", "FAKE_STDOUT", "FAKE_HANG_MS"] as const;
    const saved = keys.map((k) => process.env[k]);
    try {
      const mine = path.join(dir, "Holiday.jpg");
      fs.writeFileSync(mine, "mine");
      // The shape the default's shield keeps a second name of: not here, where no cover can take it.
      fs.writeFileSync(path.join(dir, "Holiday (abc).jpg"), "saved");
      const outputTemplate = outputTemplateIn(dir, read("{title}"));
      const own = path.join(dir, coverFolderArgs({ ...base, outputTemplate })![3].slice(5));
      fs.mkdirSync(own);
      const cover = path.join(own, "Holiday.webp");
      const stream = path.join(own, "Holiday.f137.mp4");
      process.env.FAKE_TOUCH = JSON.stringify([cover, `${stream}.part`]);
      process.env.FAKE_STDOUT = [
        `[info] Writing video thumbnail 0 to: ${cover}`,
        `[download] Destination: ${stream}`,
      ].join("\n");
      process.env.FAKE_HANG_MS = "30000";
      const stop = new AbortController();
      const states: CleanupState[] = [];
      const running = runVideoDownload(
        path.resolve("tests/fixtures/fake-ytdlp.mjs"),
        { ...base, outputTemplate, customName: true, abortSignal: stop.signal, onCleanupState: (s) => states.push(s) },
        () => undefined,
      );
      const until = Date.now() + 10_000;
      while (!states.some((s) => s.destinations.length === 1) && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(fs.readdirSync(dir).filter((f) => f.endsWith(".keep"))).toEqual([]);
      expect(states.every((s) => s.shield.length === 0)).toBe(true);
      expect(states.at(-1)?.extras).toEqual([cover]);
      stop.abort();
      await expect(running).rejects.toThrow();
      expect(fs.readdirSync(dir).sort()).toEqual(["Holiday (abc).jpg", "Holiday.jpg"]);
      expect(fs.readFileSync(mine, "utf8")).toBe("mine");
    } finally {
      keys.forEach((k, i) => (saved[i] === undefined ? delete process.env[k] : (process.env[k] = saved[i])));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 15000);

  it("a recovered run's cleanup removes the folder once it is empty, and never a folder of the person's", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "td-cover-"));
    try {
      const own = path.join(dir, ".the-downloader-0123456789ab");
      const list = path.join(own, "My List");
      fs.mkdirSync(list, { recursive: true });
      const part = path.join(list, "001 - T (id).f137.mp4");
      fs.writeFileSync(`${part}.part`, "");
      const theirs = path.join(dir, "Mine");
      fs.mkdirSync(theirs);
      removePartialDownloads([part, path.join(theirs, "x.mp4")]);
      expect(fs.readdirSync(dir)).toEqual(["Mine"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the cover folder ends with its run, except for a pause", () => {
  const base = { url: "https://e.com/v", format: "best#mp4", ffmpegPath: "/bin/ffmpeg", embedMetadata: true };
  const FAKE = path.resolve("tests/fixtures/fake-ytdlp.mjs");
  const keys = ["FAKE_TOUCH", "FAKE_STDOUT", "FAKE_STDERR", "FAKE_HANG_MS", "FAKE_EXIT"] as const;
  let saved: (string | undefined)[] = [];
  let dir = "";
  beforeEach(() => {
    saved = keys.map((k) => process.env[k]);
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "td-cover-end-"));
  });
  afterEach(() => {
    keys.forEach((k, i) => (saved[i] === undefined ? delete process.env[k] : (process.env[k] = saved[i])));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /** A custom-named download into `dir`, its cover folder made as yt-dlp makes it, and a picture of the person's. */
  function setUp() {
    const outputTemplate = outputTemplateIn(dir, read("{title}"));
    const own = path.join(dir, coverFolderArgs({ ...base, outputTemplate })![3].slice(5));
    fs.mkdirSync(own);
    fs.writeFileSync(path.join(dir, "My Video.jpg"), "mine");
    return { outputTemplate, own };
  }
  const write = (file: string, text: string) => fs.writeFileSync(file, text);
  const run = (outputTemplate: string, more: Partial<Parameters<typeof runVideoDownload>[1]> = {}) =>
    runVideoDownload(FAKE, { ...base, outputTemplate, customName: true, ...more }, () => undefined);
  async function until(check: () => boolean) {
    const deadline = Date.now() + 10_000;
    while (!check() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
  }

  it("moves a video whose post-processing failed to the download folder, and removes the rest", async () => {
    const { outputTemplate, own } = setUp();
    const video = path.join(own, "My Video.mp4");
    write(video, "whole video");
    write(path.join(own, "My Video.temp.mp4"), "half");
    write(path.join(own, "My Video.jpg"), "cover");
    process.env.FAKE_STDOUT = [
      `[info] Writing video thumbnail 0 to: ${path.join(own, "My Video.jpg")}`,
      `[download] Destination: ${video}`,
      `[EmbedThumbnail] ffmpeg: Adding thumbnail to "${video}"`,
    ].join("\n");
    process.env.FAKE_STDERR = "ERROR: Postprocessing: Unable to embed using ffprobe & ffmpeg; Conversion failed!";
    process.env.FAKE_EXIT = "1";
    await expect(run(outputTemplate)).rejects.toThrow(/Conversion failed/);
    expect(fs.readdirSync(dir).sort()).toEqual(["My Video.jpg", "My Video.mp4"]);
    expect(fs.readFileSync(path.join(dir, "My Video.mp4"), "utf8")).toBe("whole video");
    expect(fs.readFileSync(path.join(dir, "My Video.jpg"), "utf8")).toBe("mine");
  });

  it("moves out an extracted audio file whose cover failed to embed: yt-dlp deleted the stream it came from", async () => {
    const outputTemplate = outputTemplateIn(dir, read("{title}"));
    const audio = { ...base, format: "bestaudio#mp3", outputTemplate };
    const own = path.join(dir, coverFolderArgs(audio)![3].slice(5));
    fs.mkdirSync(own);
    const stream = path.join(own, "My Video.webm");
    const mp3 = path.join(own, "My Video.mp3");
    write(mp3, "whole audio");
    write(path.join(own, "My Video.temp.mp3"), "half");
    process.env.FAKE_STDOUT = [
      `[download] Destination: ${stream}`,
      `[ExtractAudio] Destination: ${mp3}`,
      `Deleting original file ${stream} (pass -k to keep)`,
      `[Metadata] Adding metadata to "${mp3}"`,
      `[EmbedThumbnail] ffmpeg: Adding thumbnail to "${mp3}"`,
    ].join("\n");
    process.env.FAKE_STDERR = "ERROR: Postprocessing: Conversion failed!";
    process.env.FAKE_EXIT = "1";
    await expect(run(outputTemplate, { format: "bestaudio#mp3" })).rejects.toThrow(/Conversion failed/);
    expect(fs.readdirSync(dir)).toEqual(["My Video.mp3"]);
    expect(fs.readFileSync(path.join(dir, "My Video.mp3"), "utf8")).toBe("whole audio");
  });

  it("leaves a half-converted audio file out: only the stream it is made from is whole", async () => {
    const outputTemplate = outputTemplateIn(dir, read("{title}"));
    const own = path.join(dir, coverFolderArgs({ ...base, format: "bestaudio#mp3", outputTemplate })![3].slice(5));
    fs.mkdirSync(own);
    const stream = path.join(own, "My Video.webm");
    const mp3 = path.join(own, "My Video.mp3");
    write(stream, "whole stream");
    process.env.FAKE_TOUCH = JSON.stringify([mp3]);
    process.env.FAKE_STDOUT = [`[download] Destination: ${stream}`, `[ExtractAudio] Destination: ${mp3}`].join("\n");
    process.env.FAKE_HANG_MS = "30000";
    const stop = new AbortController();
    const states: CleanupState[] = [];
    const running = run(outputTemplate, {
      format: "bestaudio#mp3",
      abortSignal: stop.signal,
      onCleanupState: (s) => states.push(s),
    });
    await until(() => states.some((s) => s.destinations.length > 0) && fs.existsSync(mp3));
    await new Promise((r) => setTimeout(r, 100));
    stop.abort();
    await expect(running).rejects.toThrow();
    expect(fs.readdirSync(dir)).toEqual(["My Video.webm"]);
  }, 15000);

  it("moves it out on a stop during post-processing too, never over a file of the same name", async () => {
    const { outputTemplate, own } = setUp();
    write(path.join(dir, "My Video.mp4"), "older");
    const video = path.join(own, "My Video.mp4");
    write(video, "whole video");
    process.env.FAKE_TOUCH = JSON.stringify([path.join(own, "My Video.temp.mp4")]);
    process.env.FAKE_STDOUT = [`[download] Destination: ${video}`, `[Metadata] Adding metadata to "${video}"`].join("\n");
    process.env.FAKE_HANG_MS = "30000";
    const stop = new AbortController();
    const states: CleanupState[] = [];
    const running = run(outputTemplate, { abortSignal: stop.signal, onCleanupState: (s) => states.push(s) });
    await until(() => states.some((s) => s.finished?.includes(video)));
    stop.abort();
    await expect(running).rejects.toThrow();
    expect(fs.readdirSync(dir).sort()).toEqual(["My Video (2).mp4", "My Video.jpg", "My Video.mp4"]);
    expect(fs.readFileSync(path.join(dir, "My Video.mp4"), "utf8")).toBe("older");
    expect(fs.readFileSync(path.join(dir, "My Video (2).mp4"), "utf8")).toBe("whole video");
  }, 15000);

  it("removes a partial download that failed (idle, network), with its folder", async () => {
    const { outputTemplate, own } = setUp();
    const video = path.join(own, "My Video.mp4");
    const stream = path.join(own, "My Video.f137.mp4");
    process.env.FAKE_TOUCH = JSON.stringify([`${video}.part`, `${video}.ytdl`, stream, path.join(own, "x.cover.jpg")]);
    process.env.FAKE_STDOUT = [`[download] Destination: ${stream}`, `[download] Destination: ${video}`].join("\n");
    process.env.FAKE_STDERR = "ERROR: unable to download video data: <urlopen error [Errno 61] Connection refused>";
    process.env.FAKE_EXIT = "1";
    await expect(run(outputTemplate)).rejects.toThrow(/Connection refused/);
    expect(fs.readdirSync(dir)).toEqual(["My Video.jpg"]);
  });

  it("keeps the folder on a pause, also before yt-dlp named a file in it, and a stop of the paused download removes it", async () => {
    const { outputTemplate, own } = setUp();
    fs.mkdirSync(path.join(own, "List"));
    // Written by yt-dlp before it printed anything this run reads.
    process.env.FAKE_TOUCH = JSON.stringify([path.join(own, "List", "001 - A.mp4.part")]);
    process.env.FAKE_HANG_MS = "30000";
    const pause = new AbortController();
    const states: CleanupState[] = [];
    const running = run(outputTemplate, { pauseSignal: pause.signal, onCleanupState: (s) => states.push(s) });
    await until(() => fs.existsSync(path.join(own, "List", "001 - A.mp4.part")));
    pause.abort();
    await expect(running).rejects.toBeInstanceOf(PausedError);
    expect(fs.readdirSync(path.join(own, "List"))).toEqual(["001 - A.mp4.part"]);
    const last = states.at(-1)!;
    expect(last).toEqual({ ...pausedCleanup(last), coverFolder: own, finished: [] });
    cleanUpRun(last);
    expect(fs.readdirSync(dir)).toEqual(["My Video.jpg"]);
  }, 15000);

  it("is emptied by a crashed run's cleanup from its last state, with the finished video moved out", async () => {
    const { outputTemplate, own } = setUp();
    const video = path.join(own, "My Video.mp4");
    write(video, "whole video");
    const cover = path.join(own, "id.cover.jpg");
    process.env.FAKE_TOUCH = JSON.stringify([cover, path.join(own, "My Video.temp.mp4")]);
    process.env.FAKE_STDOUT = [`[info] Writing video thumbnail 0 to: ${cover}`, `[download] Destination: ${video}`].join(
      "\n",
    );
    process.env.FAKE_HANG_MS = "30000";
    // A pause leaves the files as a worker that died would; the state a dead worker leaves is the one from before.
    const pause = new AbortController();
    const states: CleanupState[] = [];
    const running = run(outputTemplate, { pauseSignal: pause.signal, onCleanupState: (s) => states.push(s) });
    await until(() => states.some((s) => s.destinations.length > 0));
    const crashed = structuredClone(states.at(-1)!);
    pause.abort();
    await expect(running).rejects.toBeInstanceOf(PausedError);
    expect(crashed).toMatchObject({ coverFolder: own, finished: [video] });
    cleanUpRun(crashed);
    expect(fs.readdirSync(dir).sort()).toEqual(["My Video.jpg", "My Video.mp4"]);
    expect(fs.readFileSync(path.join(dir, "My Video.mp4"), "utf8")).toBe("whole video");
  }, 15000);

  it("never follows a link named like a cover folder, nor touches such a folder outside the download folder", () => {
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), "td-elsewhere-"));
    try {
      write(path.join(elsewhere, "keep.mp4"), "theirs");
      const link = path.join(dir, ".the-downloader-0123456789ab");
      fs.symlinkSync(elsewhere, link);
      discardCoverFolder(link, [path.join(link, "keep.mp4")], dir);
      cleanUpRun({ ...emptyCleanup(), coverFolder: link, finished: [path.join(link, "keep.mp4")] });
      expect(fs.readdirSync(elsewhere)).toEqual(["keep.mp4"]);
      expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
      // A real folder of that name, in a folder that is not the download's.
      const other = path.join(elsewhere, ".the-downloader-0123456789ab");
      fs.mkdirSync(other);
      write(path.join(other, "x.mp4.part"), "");
      discardCoverFolder(other, [], dir);
      expect(fs.readdirSync(other)).toEqual(["x.mp4.part"]);
      // A link inside a cover folder is removed as a link: what it points to stays.
      const own = path.join(dir, ".the-downloader-ba9876543210");
      fs.mkdirSync(own);
      fs.symlinkSync(elsewhere, path.join(own, "List"));
      discardCoverFolder(own, [path.join(own, "List", "keep.mp4")], dir);
      expect(fs.existsSync(own)).toBe(false);
      expect(fs.readdirSync(elsewhere).sort()).toEqual([".the-downloader-0123456789ab", "keep.mp4"]);
    } finally {
      fs.rmSync(elsewhere, { recursive: true, force: true });
    }
  });
});

describe("Copy Media URL", () => {
  it("copies concealed, one URL per line, so Clipboard History doesn't keep it", async () => {
    copiedToClipboard.length = 0;
    await copyMediaUrls(["https://a/v", "https://a/a"]);
    expect(copiedToClipboard).toEqual([{ content: "https://a/v\nhttps://a/a", options: { concealed: true } }]);
  });
});
