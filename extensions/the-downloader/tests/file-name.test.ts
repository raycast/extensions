import { describe, it, expect } from "vitest";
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
  clipTemplateIn,
  coverMayTake,
  outputTemplateIn,
  playlistTemplateIn,
  shieldSavedImages,
  suffixedTemplateIn,
} from "../src/lib/ytdlp";
import { liveTemplateIn } from "../src/lib/live";
import { clipSuffix } from "../src/lib/clip";
import { recordingParts } from "../src/lib/live-form";
import { idsInNames, pruneArchive } from "../src/lib/playlist-archive";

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
    expect(reasons("My Video")).toMatch(/no token/);
    expect(reasons("{uploader}/{title}")).toMatch(/\//);
    expect(reasons("..\\{title}")).toMatch(/\\/);
    expect(reasons(`${"x".repeat(170)} {title}`)).toMatch(/too long/);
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
      "%(uploader,channel&{} - |).49B%(title).138B%(upload_date>%Y-%m-%d& [{}]|)s.%(ext)s",
    );
    expect(plainName(read("{title} - {site} - {resolution} ({id})"))).toBe(
      "%(title).121B%(webpage_url_domain& - {}|).43B%(height& - {}p|)s (%(id)s).%(ext)s",
    );
    // At the start, a bracket pair takes the separator after it.
    expect(plainName(read("[{date}] {title}"))).toBe("%(upload_date>%Y-%m-%d&[{}] |)s%(title).180B.%(ext)s");
  });

  it("leaves {resolution} out of an audio file, with its separator", () => {
    const fileName = read("{title} {resolution} ({id})");
    expect(plainName(forMedia(fileName, false))).toContain("%(height& {}p|)s");
    expect(plainName(forMedia(fileName, true))).toBe("%(title).166B (%(id)s).%(ext)s");
  });

  it("keeps the playlist number, and adds the id a playlist's archive needs", () => {
    expect(playlistName(read("{title}"))).toBe("%(playlist_index)03d - %(title).158B (%(id)s).%(ext)s");
    expect(playlistName(read("{id} {title}"))).toBe("%(playlist_index)03d - %(id)s %(title).160B.%(ext)s");
  });

  it("puts a clip's or a dub's suffix and a recording's start time last; a recording's title is fulltitle", () => {
    expect(suffixedName(read("{title}"), " [de]")).toBe("%(title).160B [de].%(ext)s");
    expect(liveName(read("{uploader} - {title}"), "2026-12-20 05.02.07")).toBe(
      "%(uploader,channel&{} - |).47B%(fulltitle,title).133B 2026-12-20 05.02.07.%(ext)s",
    );
  });

  it("keeps every name's budget under 255 bytes with yt-dlp's additions", () => {
    // The bytes a name can take: each cut field's budget, the text between fields, and room for the uncut ones
    // (an id of 24 bytes, a date, a resolution, a playlist number of five digits) and for `.f137.webm.part-Frag12345.part`.
    const FIELD = /%\(([^()&|]*)(?:&([^|()]*))?\|?\)(?:\.(\d+)B|s|03d)/g;
    const UNCUT: Record<string, number> = { id: 24, ext: 4, playlist_index: 5, "upload_date>%Y-%m-%d": 10, height: 6 };
    const most = (name: string) =>
      [...name.matchAll(FIELD)].reduce(
        (sum, m) => sum + (m[3] ? Number(m[3]) : UNCUT[m[1]] + Buffer.byteLength((m[2] ?? "{}").replace("{}", ""))),
        0,
      ) +
      Buffer.byteLength(name.replace(FIELD, "").replace(/%%/g, "%")) +
      26;
    for (const text of ["{uploader} - {title} [{date}]", "{title}", "{site} {uploader} {title} {title} {id}", "{id}"]) {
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

describe("the playlist archive with any template", () => {
  it("finds an id as a whole word of a finished file of the kind", () => {
    const names = [
      "001 - Title (aaaaaaaaaaa).mp4",
      "002 - bbbbbbbbbbb - Other.mkv",
      "003 - xccccccccccc.mp4",
      "004 - Song dddddddddd.mp3",
      "005 - eeeeeeeeeee.f137.mp4",
      "006 - fffffffffff.mp4.part",
      "007 - g.g (1:2).webm",
    ];
    const ids = ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc", "dddddddddd", "eeeeeeeeeee", "fffffffffff", "g.g", "1:2"];
    expect([...idsInNames(ids, names, "video")].sort()).toEqual(["1:2", "aaaaaaaaaaa", "bbbbbbbbbbb", "g.g"]);
    expect([...idsInNames(ids, names, "audio")]).toEqual(["dddddddddd"]);
  });

  it("prunes only the videos whose files are gone, as before for the default shape", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "td-archive-"));
    try {
      const list = path.join(dir, "List");
      fs.mkdirSync(list);
      fs.writeFileSync(path.join(list, "001 - A (id1).mp4"), "");
      fs.writeFileSync(path.join(list, "002 - id2 - B.mp4"), "");
      fs.writeFileSync(path.join(list, "003 - C (id3).f137.mp4"), "");
      const archive = path.join(dir, "archive.txt");
      fs.writeFileSync(archive, "youtube id1\r\nyoutube id2\nyoutube id3\nyoutube id4\n");
      pruneArchive(archive, dir, "video");
      expect(fs.readFileSync(archive, "utf8")).toBe("youtube id1\nyoutube id2\n");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("pictures a cover may take the name of", () => {
  it("only `Title (id)` pictures with the default name, every picture with a custom one", () => {
    const def = coverMayTake(outputTemplateIn("/out"));
    expect(def.test("Video (abc).webp")).toBe(true);
    expect(def.test("Video.webp")).toBe(false);
    expect(coverMayTake(playlistTemplateIn("/out")).test("Video.jpg")).toBe(false);
    expect(coverMayTake(suffixedTemplateIn("/out", " [de]")).test("Video.jpg")).toBe(false);
    const custom = coverMayTake(outputTemplateIn("/out", read("{title}")));
    expect(custom.test("Video.webp")).toBe(true);
    expect(custom.test("Video.mp4")).toBe(false);
  });

  it("keeps a picture a custom name's cover would take", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "td-shield-"));
    try {
      const picture = path.join(dir, "Video.webp");
      fs.writeFileSync(picture, "mine");
      const restore = shieldSavedImages(dir, undefined, coverMayTake(outputTemplateIn(dir, read("{title}"))));
      // What yt-dlp does with an existing file of the cover's name: deletes it, then writes its own and embeds it.
      fs.rmSync(picture);
      restore([picture]);
      expect(fs.readFileSync(picture, "utf8")).toBe("mine");
      expect(fs.readdirSync(dir)).toEqual(["Video.webp"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
