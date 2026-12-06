import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { probeCapabilities } from "../../src/lib/convert/capabilities";
import { conversionsFor, convertFile } from "../../src/lib/convert/registry";
import type { Capabilities } from "../../src/lib/convert/types";
import { fingerprint } from "../../src/lib/filesystem/stat";
import { createJournal } from "../../src/lib/operations/journal";
import { undoOperation } from "../../src/lib/operations/undo";
import { createMemoryStore } from "../../src/lib/storage/versioned";
import {
  changeFrameRate,
  editAudioTags,
  imageSize,
  mergeFilter,
  mergeMedia,
  normalizeAudio,
  probeStreams,
  waveform,
} from "../../src/lib/media/kit";
import { runFile } from "../../src/lib/shell/run";
import { searchPaths, which } from "../../src/lib/shell/which";
import { fakeTrash, handlers, tempDir } from "../helpers";

/**
 * Every ffmpeg feature, end to end, with real files made by ffmpeg itself. Skipped where ffmpeg isn't
 * installed (it's optional); on this Mac and on CI with `brew install ffmpeg` they all run.
 */
const FFMPEG = await which("ffmpeg");
const FFPROBE = FFMPEG ? join(dirname(FFMPEG), "ffprobe") : undefined;
const ctx = () => ({ handlers: handlers().handlers });
const created = (r: { status: string; path?: string }) => {
  if (r.status !== "created") throw new Error(`expected a created file, got ${r.status}`);
  return r.path as string;
};

interface Probe {
  streams: {
    codec_type: string;
    codec_name: string;
    width?: number;
    height?: number;
    avg_frame_rate?: string;
    disposition?: { attached_pic?: number };
  }[];
  format: { format_name: string; duration?: string; tags?: Record<string, string> };
}

async function probe(path: string): Promise<Probe> {
  const { stdout } = await runFile(FFPROBE as string, [
    "-v",
    "error",
    "-show_streams",
    "-show_format",
    "-of",
    "json",
    path,
  ]);
  return JSON.parse(stdout) as Probe;
}

const codecs = (p: Probe) => p.streams.map((s) => `${s.codec_type}:${s.codec_name}`);
const tag = (p: Probe, key: string) => Object.entries(p.format.tags ?? {}).find(([k]) => k.toLowerCase() === key)?.[1];

/** Makes a test file with ffmpeg's built-in generators: colour bars and a tone. */
async function make(path: string, args: string[], options: { video?: string; seconds?: number; audio?: boolean } = {}) {
  const seconds = options.seconds ?? 1;
  const inputs = [
    ...(options.video ? ["-f", "lavfi", "-i", `testsrc=size=${options.video}:rate=25:duration=${seconds}`] : []),
    ...(options.audio === false ? [] : ["-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`]),
  ];
  await runFile(FFMPEG as string, ["-hide_banner", "-loglevel", "error", "-y", ...inputs, ...args, path], {
    timeoutMs: 60_000,
  });
  return path;
}

let caps: Capabilities;
beforeAll(async () => {
  caps = await probeCapabilities(searchPaths());
});

describe.skipIf(!FFMPEG)("ffmpeg conversions", () => {
  it("finds ffmpeg and ffprobe", () => {
    expect(caps.tools.ffmpeg).toBe(FFMPEG);
    expect(caps.tools.ffprobe).toBe(FFPROBE);
  });

  it("offers every video target for formats macOS can't read, and prefers built-in tools for the rest", () => {
    for (const e of ["mkv", "avi", "webm", "wmv", "flv", "mpg", "mpeg", "ts", "mts", "m2ts"]) {
      const ids = [...conversionsFor(e, caps).values()].filter((r) => r.converter.id === "ffmpeg");
      expect(ids.map((r) => r.conversion.id).sort()).toEqual(
        ["video:gif", "video:m4a", "video:mp3", "video:mp4", "video:webm"].filter((id) => id !== `video:${e}`).sort(),
      );
    }
    // MOV → MP4 stays with avconvert; ffmpeg adds the formats avconvert can't make.
    const mov = conversionsFor("mov", caps);
    expect(mov.get("video:mp4")?.converter.id).toBe("avconvert");
    expect(mov.get("video:gif")?.converter.id).toBe("ffmpeg");
    expect(mov.get("video:webm")?.converter.id).toBe("ffmpeg");
    for (const e of ["ogg", "oga", "opus", "wma", "amr"]) {
      const ids = [...conversionsFor(e, caps).keys()].sort();
      expect(ids).toEqual(
        ["audio:flac", "audio:m4a", "audio:mp3", "audio:opus", "audio:wav"].filter((id) => id !== `audio:${e}`).sort(),
      );
    }
    // Built-in afconvert still handles WAV → M4A.
    expect(conversionsFor("wav", caps).get("audio:m4a")?.converter.id).toBe("afconvert");
    expect(conversionsFor("wav", caps).get("audio:opus")?.converter.id).toBe("ffmpeg");
  });

  it("converts a video to every target, with progress", { timeout: 300_000 }, async () => {
    const dir = await tempDir();
    const mkv = await make(join(dir, "clip.mkv"), ["-c:v", "mpeg4", "-c:a", "aac"], { video: "160x120", seconds: 2 });
    const expected: Record<string, { name: string; codecs: string[] }> = {
      "video:mp4": { name: "clip.mp4", codecs: ["video:h264", "audio:aac"] },
      "video:webm": { name: "clip.webm", codecs: ["video:vp9", "audio:opus"] },
      "video:gif": { name: "clip.gif", codecs: ["video:gif"] },
      "video:mp3": { name: "clip.mp3", codecs: ["audio:mp3"] },
      "video:m4a": { name: "clip.m4a", codecs: ["audio:aac"] },
    };
    for (const [id, want] of Object.entries(expected)) {
      const progress: number[] = [];
      const out = created(
        await convertFile(mkv, id, { quality: 80, onProgress: (f) => progress.push(f) }, caps, ctx().handlers),
      );
      expect(out).toBe(join(dir, want.name));
      expect(codecs(await probe(out))).toEqual(want.codecs);
      expect(progress.length).toBeGreaterThan(0);
      expect(progress.every((f) => f >= 0 && f <= 1)).toBe(true);
      expect(progress.at(-1)).toBeGreaterThan(0.9);
    }
    const gif = await probe(join(dir, "clip.gif"));
    expect(gif.streams[0]).toMatchObject({ width: 160, height: 120 });
    // Nothing but the outputs and the source: no temp files left behind.
    expect((await readdir(dir)).sort()).toEqual(
      ["clip.gif", "clip.m4a", "clip.mkv", "clip.mp3", "clip.mp4", "clip.webm"].sort(),
    );
  });

  it("reads every video container it offers", { timeout: 300_000 }, async () => {
    const dir = await tempDir();
    const sources: [string, string[]][] = [
      ["a.avi", ["-c:v", "mpeg4", "-c:a", "libmp3lame"]],
      ["b.webm", ["-c:v", "libvpx-vp9", "-deadline", "realtime", "-c:a", "libopus"]],
      ["c.wmv", ["-c:v", "msmpeg4", "-c:a", "wmav2"]],
      ["d.flv", ["-c:v", "flv", "-c:a", "libmp3lame", "-ar", "44100"]],
      ["e.mpg", ["-c:v", "mpeg2video", "-c:a", "mp2"]],
      ["f.ts", ["-c:v", "mpeg2video", "-c:a", "mp2", "-f", "mpegts"]],
    ];
    for (const [name, args] of sources) {
      const src = await make(join(dir, name), args, { video: "160x120" });
      const out = created(await convertFile(src, "video:mp4", { quality: 80 }, caps, ctx().handlers));
      expect(codecs(await probe(out))).toEqual(["video:h264", "audio:aac"]);
    }
  });

  it("converts audio to every target and keeps the source", { timeout: 300_000 }, async () => {
    const dir = await tempDir();
    const ogg = await make(join(dir, "tone.ogg"), ["-c:a", "libopus"]);
    const before = await readFile(ogg);
    const expected: Record<string, [string, string]> = {
      "audio:mp3": ["tone.mp3", "audio:mp3"],
      "audio:m4a": ["tone.m4a", "audio:aac"],
      "audio:wav": ["tone.wav", "audio:pcm_s16le"],
      "audio:flac": ["tone.flac", "audio:flac"],
      "audio:opus": ["tone.opus", "audio:opus"],
    };
    for (const [id, [name, codec]] of Object.entries(expected)) {
      const out = created(await convertFile(ogg, id, { quality: 80 }, caps, ctx().handlers));
      expect(out).toBe(join(dir, name));
      expect(codecs(await probe(out))).toEqual([codec]);
    }
    expect((await readFile(ogg)).equals(before)).toBe(true);
    // Other audio formats ffmpeg reads.
    const wma = await make(join(dir, "w.wma"), ["-c:a", "wmav2"]);
    expect(
      codecs(await probe(created(await convertFile(wma, "audio:mp3", { quality: 80 }, caps, ctx().handlers)))),
    ).toEqual(["audio:mp3"]);
    const opus = await make(join(dir, "o.opus"), ["-c:a", "libopus"]);
    expect(
      codecs(await probe(created(await convertFile(opus, "audio:wav", { quality: 80 }, caps, ctx().handlers)))),
    ).toEqual(["audio:pcm_s16le"]);
  });

  it("never overwrites: a name in use gets a free one", { timeout: 120_000 }, async () => {
    const dir = await tempDir();
    const ogg = await make(join(dir, "t.ogg"), ["-c:a", "libopus"]);
    await writeFile(join(dir, "t.mp3"), "mine");
    const out = created(await convertFile(ogg, "audio:mp3", { quality: 80 }, caps, ctx().handlers));
    expect(out).toBe(join(dir, "t 2.mp3"));
    expect(await readFile(join(dir, "t.mp3"), "utf8")).toBe("mine");
  });

  it("stops when cancelled and leaves nothing behind", { timeout: 120_000 }, async () => {
    const dir = await tempDir();
    const mkv = await make(join(dir, "long.mkv"), ["-c:v", "mpeg4", "-c:a", "aac"], { video: "640x480", seconds: 30 });
    const controller = new AbortController();
    const run = convertFile(
      mkv,
      "video:webm",
      { quality: 80, signal: controller.signal, onProgress: () => controller.abort() },
      caps,
      ctx().handlers,
    );
    await expect(run).rejects.toThrow();
    expect(await readdir(dir)).toEqual(["long.mkv"]);
  });

  it("reports a broken file clearly and cleans up", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "broken.mkv"), "not a video");
    await expect(
      convertFile(join(dir, "broken.mkv"), "video:mp4", { quality: 80 }, caps, ctx().handlers),
    ).rejects.toThrow(/broken\.mkv|Invalid data/i);
    expect(await readdir(dir)).toEqual(["broken.mkv"]);
  });
});

describe.skipIf(!FFMPEG)("Media Toolkit with ffmpeg", () => {
  it("changes the frame rate and keeps the sound", { timeout: 120_000 }, async () => {
    const dir = await tempDir();
    const clip = await make(join(dir, "v.mp4"), ["-c:v", "libx264", "-c:a", "aac"], { video: "160x120", seconds: 2 });
    for (const fps of [15, 30, 60]) {
      const out = created(await changeFrameRate(clip, fps, FFMPEG, ctx()));
      expect(out).toBe(join(dir, `v (${fps} fps).mp4`));
      const p = await probe(out);
      expect(p.streams.find((s) => s.codec_type === "video")?.avg_frame_rate).toBe(`${fps}/1`);
      expect(codecs(p)).toContain("audio:aac");
    }
  });

  it("merges clips, even of different sizes or without sound", { timeout: 300_000 }, async () => {
    const dir = await tempDir();
    const a = await make(join(dir, "a.mp4"), ["-c:v", "libx264", "-c:a", "aac"], { video: "320x240", seconds: 1 });
    const b = await make(join(dir, "b.mov"), ["-c:v", "libx264", "-c:a", "aac"], { video: "160x90", seconds: 1 });
    const silent = await make(join(dir, "c.mp4"), ["-c:v", "libx264"], { video: "320x240", audio: false });
    const out = created(await mergeMedia([a, b, silent], FFMPEG, ctx()));
    expect(out).toBe(join(dir, "a (merged).mp4"));
    const p = await probe(out);
    expect(codecs(p)).toEqual(["video:h264", "audio:aac"]);
    expect(p.streams[0]).toMatchObject({ width: 320, height: 240 });
    expect(Number(p.format.duration)).toBeCloseTo(3, 0);
  });

  it("merges audio files of different formats", { timeout: 120_000 }, async () => {
    const dir = await tempDir();
    const a = await make(join(dir, "one.mp3"), ["-c:a", "libmp3lame"], { seconds: 1 });
    const b = await make(join(dir, "two.flac"), ["-c:a", "flac", "-ar", "48000", "-ac", "2"], { seconds: 2 });
    const out = created(await mergeMedia([a, b], FFMPEG, ctx()));
    expect(out).toBe(join(dir, "one (merged).m4a"));
    const p = await probe(out);
    expect(codecs(p)).toEqual(["audio:aac"]);
    expect(Number(p.format.duration)).toBeCloseTo(3, 0);
    await expect(mergeMedia([a], FFMPEG, ctx())).rejects.toThrow(/at least two/);
  });

  it("normalizes loudness and draws a waveform", { timeout: 120_000 }, async () => {
    const dir = await tempDir();
    const mp3 = await make(join(dir, "talk.mp3"), ["-c:a", "libmp3lame"], { seconds: 2 });
    const norm = created(await normalizeAudio(mp3, FFMPEG, ctx()));
    expect(norm).toBe(join(dir, "talk (normalized).m4a"));
    expect(codecs(await probe(norm))).toEqual(["audio:aac"]);
    const png = created(await waveform(mp3, FFMPEG, ctx()));
    expect(png).toBe(join(dir, "talk (waveform).png"));
    expect(await imageSize(png)).toEqual({ width: 1600, height: 320 });
    // A video's sound track works too.
    const clip = await make(join(dir, "v.mp4"), ["-c:v", "libx264", "-c:a", "aac"], { video: "160x120" });
    expect(codecs(await probe(created(await normalizeAudio(clip, FFMPEG, ctx()))))).toEqual(["audio:aac"]);
  });

  it("writes tags to every supported format without re-encoding, and Undo restores", { timeout: 300_000 }, async () => {
    const dir = await tempDir();
    const backups = join(dir, ".backups");
    const files: [string, string[], string][] = [
      ["s.mp3", ["-c:a", "libmp3lame"], "mp3"],
      ["s.m4a", ["-c:a", "aac"], "aac"],
      ["s.flac", ["-c:a", "flac"], "flac"],
      ["s.aiff", ["-c:a", "pcm_s16be"], "pcm_s16be"],
      ["s.wav", ["-c:a", "pcm_s16le"], "pcm_s16le"],
    ];
    for (const [name, args, codec] of files) {
      const path = await make(join(dir, name), args);
      const original = await readFile(path);
      const { backupPath } = await editAudioTags(
        path,
        { title: "Song", artist: "Band", album: "Record", date: "2024", genre: "Rock", track: "3" },
        backups,
        FFMPEG,
        {},
      );
      const p = await probe(path);
      expect(codecs(p)).toEqual([`audio:${codec}`]);
      expect(tag(p, "title")).toBe("Song");
      expect(tag(p, "artist")).toBe("Band");
      if (name !== "s.wav") expect(tag(p, "album")).toBe("Record");
      expect((await readFile(backupPath)).equals(original)).toBe(true);
      const journal = createJournal(createMemoryStore(), { enabled: true, maxEntries: 100 });
      const op = (await journal.record({
        type: "edit",
        label: `Edited tags of ${name}`,
        items: [{ path, fingerprint: (await fingerprint(path))!, backupPath }],
      }))!;
      expect((await undoOperation(op, fakeTrash().trash)).status).toBe("undone");
      expect((await readFile(path)).equals(original)).toBe(true);
    }
  });

  it("adds cover art from PNG or JPEG", { timeout: 120_000 }, async () => {
    const dir = await tempDir();
    const backups = join(dir, ".backups");
    const png = await make(join(dir, "cover.png"), ["-frames:v", "1"], { video: "64x64", audio: false });
    const jpg = await make(join(dir, "cover.jpg"), ["-frames:v", "1"], { video: "64x64", audio: false });
    for (const [name, args, art, codec] of [
      ["a.mp3", ["-c:a", "libmp3lame"], png, "png"],
      ["b.m4a", ["-c:a", "aac"], jpg, "mjpeg"],
      ["c.flac", ["-c:a", "flac"], png, "png"],
    ] as const) {
      const path = await make(join(dir, name), [...args]);
      await editAudioTags(path, { title: "T" }, backups, FFMPEG, {}, art);
      const p = await probe(path);
      const cover = p.streams.find((s) => s.codec_type === "video");
      expect(cover).toMatchObject({ codec_name: codec, width: 64, height: 64 });
      expect(cover?.disposition?.attached_pic).toBe(1);
      expect(tag(p, "title")).toBe("T");
    }
  });

  it("refuses formats that can't hold tags and leaves the file alone", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    const ogg = await make(join(dir, "x.ogg"), ["-c:a", "libopus"]);
    const before = (await stat(ogg)).mtimeMs;
    await expect(editAudioTags(ogg, { title: "x" }, join(dir, "b"), FFMPEG, {})).rejects.toThrow(/\.ogg/);
    expect((await stat(ogg)).mtimeMs).toBe(before);
    await writeFile(join(dir, "bad.mp3"), "not audio");
    await expect(editAudioTags(join(dir, "bad.mp3"), { title: "x" }, join(dir, "b"), FFMPEG, {})).rejects.toThrow();
    expect(await readFile(join(dir, "bad.mp3"), "utf8")).toBe("not audio");
    expect((await readdir(dir)).sort()).toEqual(["bad.mp3", "x.ogg"]);
  });
});

describe("merge planning (no ffmpeg needed)", () => {
  it("fits clips to the first one's size and fills missing sound with silence", () => {
    expect(
      mergeFilter(
        [
          { video: { width: 1919, height: 1081 }, audio: true, duration: 2 },
          { video: { width: 640, height: 480 }, audio: false, duration: 1.5 },
        ],
        true,
      ),
    ).toBe(
      "[0:v:0]scale=1920:1082:force_original_aspect_ratio=decrease,pad=1920:1082:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[v0];" +
        "[0:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a0];" +
        "[1:v:0]scale=1920:1082:force_original_aspect_ratio=decrease,pad=1920:1082:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[v1];" +
        "anullsrc=r=48000:cl=stereo:d=1.500,aformat=sample_fmts=fltp[a1];" +
        "[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]",
    );
    expect(
      mergeFilter(
        [
          { audio: true, duration: 1 },
          { audio: true, duration: 0 },
        ],
        false,
      ),
    ).toBe(
      "[0:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a0];" +
        "[1:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a1];[a0][a1]concat=n=2:v=0:a=1[a]",
    );
    // Unknown sizes fall back to 720p.
    expect(mergeFilter([{ video: { width: 0, height: 0 }, audio: true, duration: 0 }], true)).toContain(
      "scale=1280:720",
    );
  });

  it("assumes sound is present when ffprobe can't be run", async () => {
    expect(await probeStreams("/nowhere/ffmpeg", "/x/clip.mkv")).toEqual({
      video: { width: 0, height: 0 },
      audio: true,
      duration: 0,
    });
    expect(await probeStreams("/nowhere/ffmpeg", "/x/song.ogg")).toEqual({
      video: undefined,
      audio: true,
      duration: 0,
    });
  });
});
