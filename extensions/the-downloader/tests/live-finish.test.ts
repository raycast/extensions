// tests/live-finish.test.ts
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FinishError, finishRecording, moveToFreeName } from "../src/lib/live-finish";
import { AbortError } from "../src/lib/run";

function has(tool: string): boolean {
  try {
    execFileSync(tool, ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
// The inputs are made and the outputs read with the machine's ffmpeg; without it there is nothing to test against.
const tools = has("ffmpeg") && has("ffprobe");
const d = describe.skipIf(!tools);

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), "live-finish-"));
const ffmpeg = (...args: string[]) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
const VIDEO = ["-f", "lavfi", "-i", "testsrc=size=64x48:rate=10:duration=2"];
const AUDIO = ["-f", "lavfi", "-i", "sine=frequency=440:duration=2"];
const H264 = ["-c:v", "libx264", "-g", "5", "-pix_fmt", "yuv420p"];

/** What a from-now recording is: MPEG-TS with H.264 and AAC, whatever its name says. */
function ts(file: string) {
  ffmpeg(...VIDEO, ...AUDIO, ...H264, "-c:a", "aac", "-f", "mpegts", file);
  return file;
}

/** A from-start stream as yt-dlp writes it: fragmented MP4, cut off mid-file as a kill leaves it. */
function fragmented(file: string, kind: "video" | "audio") {
  const input = kind === "video" ? [...VIDEO, ...H264, "-an"] : [...AUDIO, "-c:a", "aac", "-vn"];
  ffmpeg(...input, "-movflags", "frag_keyframe+empty_moov", "-f", "mp4", file);
  const size = fs.statSync(file).size;
  fs.truncateSync(file, Math.floor(size * 0.7));
  return file;
}

type Probe = {
  format: { format_name: string; duration?: string; tags?: Record<string, string> };
  streams: { codec_type: string; codec_name: string }[];
};
function probe(file: string): Probe {
  return JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], {
      encoding: "utf8",
    }),
  );
}
const kinds = (p: Probe) => p.streams.map((s) => s.codec_type).sort();
const leftoversIn = (folder: string) => fs.readdirSync(folder).sort();

d("finishRecording", () => {
  it("makes a real MP4 of MPEG-TS named .mp4, with the title and link, and removes the input", async () => {
    const folder = dir();
    const input = ts(path.join(folder, "ISS (abc) 2026-12-20 05.02.07.mp4"));
    expect(probe(input).format.format_name).toBe("mpegts");
    const { filePath } = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [input],
      target: { kind: "video", container: "mp4" },
      outputBase: path.join(folder, "ISS (abc) 2026-12-20 05.02.07"),
      title: "ISS live",
      url: "https://www.youtube.com/@NASA/live",
    });
    // The finished file takes the recording's own name: it replaces the input, which was the recording.
    expect(filePath).toBe(input);
    const p = probe(filePath);
    expect(p.format.format_name).toContain("mp4");
    expect(kinds(p)).toEqual(["audio", "video"]);
    expect(Number(p.format.duration)).toBeGreaterThan(1.5);
    expect(p.format.tags?.title).toBe("ISS live");
    expect(p.format.tags?.comment).toBe("https://www.youtube.com/@NASA/live");
    expect(leftoversIn(folder)).toEqual(["ISS (abc) 2026-12-20 05.02.07.mp4"]);
  });

  it("finishes the .part a hard stop left", async () => {
    const folder = dir();
    const input = ts(path.join(folder, "ISS (abc).mp4.part"));
    fs.truncateSync(input, Math.floor(fs.statSync(input).size * 0.7));
    const { filePath } = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [input],
      target: { kind: "video", container: "mp4" },
      outputBase: path.join(folder, "ISS (abc)"),
    });
    expect(filePath).toBe(path.join(folder, "ISS (abc).mp4"));
    expect(probe(filePath).format.format_name).toContain("mp4");
    expect(fs.existsSync(input)).toBe(false);
    expect(leftoversIn(folder)).toEqual(["ISS (abc).mp4"]);
  });

  it("merges a from-start recording's video-only and audio-only streams that a kill cut off", async () => {
    const folder = dir();
    const video = fragmented(path.join(folder, "ISS (abc).f394.mp4.part"), "video");
    const audio = fragmented(path.join(folder, "ISS (abc).f140.mp4.part"), "audio");
    const { filePath } = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [video, audio],
      target: { kind: "video", container: "mp4" },
      outputBase: path.join(folder, "ISS (abc)"),
    });
    const p = probe(filePath);
    expect(p.format.format_name).toContain("mp4");
    expect(kinds(p)).toEqual(["audio", "video"]);
    expect(Number(p.format.duration)).toBeGreaterThan(0.5);
    expect(leftoversIn(folder)).toEqual(["ISS (abc).mp4"]);
  });

  it("puts H.264 and AAC asked into WebM into MKV", async () => {
    const folder = dir();
    const input = ts(path.join(folder, "ISS (abc).mp4"));
    const { filePath } = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [input],
      target: { kind: "video", container: "webm" },
      outputBase: path.join(folder, "ISS (abc)"),
    });
    expect(filePath).toBe(path.join(folder, "ISS (abc).mkv"));
    expect(probe(filePath).format.format_name).toContain("matroska");
    expect(leftoversIn(folder)).toEqual(["ISS (abc).mkv"]);
  });

  it("makes an audio file of a recording with video and audio: copied into M4A, encoded into MP3", async () => {
    const folder = dir();
    const m4a = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [ts(path.join(folder, "a.mp4"))],
      target: { kind: "audio", format: "m4a" },
      outputBase: path.join(folder, "a"),
      title: "ISS live",
    });
    expect(m4a.filePath).toBe(path.join(folder, "a.m4a"));
    let p = probe(m4a.filePath);
    expect(p.streams.map((s) => `${s.codec_type}:${s.codec_name}`)).toEqual(["audio:aac"]);
    expect(p.format.tags?.title).toBe("ISS live");

    const mp3 = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [ts(path.join(folder, "b.mp4.part"))],
      target: { kind: "audio", format: "mp3" },
      outputBase: path.join(folder, "b"),
    });
    p = probe(mp3.filePath);
    expect(mp3.filePath).toBe(path.join(folder, "b.mp3"));
    expect(p.streams.map((s) => `${s.codec_type}:${s.codec_name}`)).toEqual(["audio:mp3"]);
    expect(leftoversIn(folder)).toEqual(["a.m4a", "b.mp3"]);
  });

  it("takes the audio from the audio-only stream of two", async () => {
    const folder = dir();
    const video = fragmented(path.join(folder, "x.f394.mp4.part"), "video");
    const audio = fragmented(path.join(folder, "x.f140.mp4.part"), "audio");
    const { filePath } = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [video, audio],
      target: { kind: "audio", format: "opus" },
      outputBase: path.join(folder, "x"),
    });
    expect(filePath).toBe(path.join(folder, "x.opus"));
    expect(probe(filePath).streams.map((s) => s.codec_name)).toEqual(["opus"]);
    expect(leftoversIn(folder)).toEqual(["x.opus"]);
  });

  it("keeps a corrupt input and says so, and leaves no temporary file", async () => {
    const folder = dir();
    const input = path.join(folder, "ISS (abc).mp4.part");
    fs.writeFileSync(input, Buffer.alloc(4096, 7));
    const error = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [input],
      target: { kind: "video", container: "mp4" },
      outputBase: path.join(folder, "ISS (abc)"),
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FinishError);
    expect((error as FinishError).kept).toEqual([input]);
    expect((error as FinishError).message).toContain(input);
    expect(leftoversIn(folder)).toEqual(["ISS (abc).mp4.part"]);
  });

  it("keeps an input that ffmpeg reads but holds nothing the target can take", async () => {
    const folder = dir();
    const input = path.join(folder, "v.mp4.part");
    ffmpeg(...VIDEO, ...H264, "-an", "-f", "mpegts", input);
    const error = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [input],
      target: { kind: "audio", format: "mp3" },
      outputBase: path.join(folder, "v"),
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FinishError);
    expect((error as FinishError).kept).toEqual([input]);
    expect(leftoversIn(folder)).toEqual(["v.mp4.part"]);
  });

  it("never writes over a file of the final name", async () => {
    const folder = dir();
    const other = path.join(folder, "ISS (abc).mp4");
    fs.writeFileSync(other, "someone else's file");
    const input = ts(path.join(folder, "ISS (abc).mp4.part"));
    const { filePath } = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [input],
      target: { kind: "video", container: "mp4" },
      outputBase: path.join(folder, "ISS (abc)"),
    });
    expect(filePath).toBe(path.join(folder, "ISS (abc) (2).mp4"));
    expect(fs.readFileSync(other, "utf8")).toBe("someone else's file");
    expect(leftoversIn(folder)).toEqual(["ISS (abc) (2).mp4", "ISS (abc).mp4"]);
  });

  it("never writes over a file that appeared at the final name while ffmpeg ran", async () => {
    const folder = dir();
    const other = path.join(folder, "ISS (abc).mp4");
    const input = ts(path.join(folder, "ISS (abc).mp4.part"));
    // The machine's ffmpeg, behind a stand-in that makes the other file as the conversion starts.
    process.env.FAKE_FF_REAL = "1";
    process.env.FAKE_FF_CREATE = JSON.stringify([other, "someone else's file"]);
    try {
      const { filePath } = await finishRecording({
        ffmpegPath: path.resolve("tests/fixtures/fake-ffmpeg.mjs"),
        inputs: [input],
        target: { kind: "video", container: "mp4" },
        outputBase: path.join(folder, "ISS (abc)"),
      });
      expect(filePath).toBe(path.join(folder, "ISS (abc) (2).mp4"));
      expect(probe(filePath).format.format_name).toContain("mp4");
    } finally {
      delete process.env.FAKE_FF_REAL;
      delete process.env.FAKE_FF_CREATE;
    }
    expect(fs.readFileSync(other, "utf8")).toBe("someone else's file");
    expect(leftoversIn(folder)).toEqual(["ISS (abc) (2).mp4", "ISS (abc).mp4"]);
  });

  it("moves to a free name without ever replacing one", () => {
    const folder = dir();
    const from = path.join(folder, "t.tmp");
    fs.writeFileSync(from, "new");
    fs.writeFileSync(path.join(folder, "a.mp4"), "old");
    expect(moveToFreeName(from, folder, "a", "mp4")).toBe(path.join(folder, "a (2).mp4"));
    expect(fs.readFileSync(path.join(folder, "a.mp4"), "utf8")).toBe("old");
    expect(fs.readFileSync(path.join(folder, "a (2).mp4"), "utf8")).toBe("new");
    // The recording's own name is taken over.
    fs.writeFileSync(from, "finished");
    expect(moveToFreeName(from, folder, "a", "mp4", [path.join(folder, "a.mp4")])).toBe(path.join(folder, "a.mp4"));
    expect(fs.readFileSync(path.join(folder, "a.mp4"), "utf8")).toBe("finished");
    expect(leftoversIn(folder)).toEqual(["a (2).mp4", "a.mp4"]);
  });

  it("returns an input that already is the asked container as it is, renamed when its name is not the final one", async () => {
    const folder = dir();
    const merged = path.join(folder, "merged.mp4");
    ffmpeg(...VIDEO, ...AUDIO, ...H264, "-c:a", "aac", "-f", "mp4", merged);
    const inode = fs.statSync(merged).ino;
    const same = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [merged],
      target: { kind: "video", container: "mp4" },
      outputBase: path.join(folder, "merged"),
    });
    expect(same.filePath).toBe(merged);
    expect(fs.statSync(merged).ino).toBe(inode);

    fs.writeFileSync(path.join(folder, "ISS.mp4"), "taken");
    const renamed = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [merged],
      target: { kind: "video", container: "mp4" },
      outputBase: path.join(folder, "ISS"),
    });
    expect(renamed.filePath).toBe(path.join(folder, "ISS (2).mp4"));
    expect(fs.statSync(renamed.filePath).ino).toBe(inode);
    expect(leftoversIn(folder)).toEqual(["ISS (2).mp4", "ISS.mp4"]);
  });

  it("keeps the inputs when there is nothing to finish from or a file is missing", async () => {
    const folder = dir();
    const input = ts(path.join(folder, "a.mp4.part"));
    const missing = path.join(folder, "b.mp4.part");
    const error = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [input, missing],
      target: { kind: "video", container: "mp4" },
      outputBase: path.join(folder, "a"),
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FinishError);
    expect((error as FinishError).kept).toEqual([input]);
    const none = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [],
      target: { kind: "video", container: "mp4" },
      outputBase: path.join(folder, "a"),
    }).catch((e: unknown) => e);
    expect(none).toBeInstanceOf(FinishError);
    expect((none as FinishError).kept).toEqual([]);
    expect(leftoversIn(folder)).toEqual(["a.mp4.part"]);
  });

  it("stops on an abort with the inputs kept and no temporary file", async () => {
    const folder = dir();
    const input = ts(path.join(folder, "a.mp4"));
    const abort = new AbortController();
    abort.abort();
    const error = await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [input],
      target: { kind: "video", container: "mkv" },
      outputBase: path.join(folder, "a"),
      signal: abort.signal,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AbortError);
    expect(leftoversIn(folder)).toEqual(["a.mp4"]);
  });

  it("reports the pid of each ffmpeg it starts", async () => {
    const folder = dir();
    const pids: number[] = [];
    await finishRecording({
      ffmpegPath: "ffmpeg",
      inputs: [ts(path.join(folder, "a.mp4"))],
      target: { kind: "video", container: "mkv" },
      outputBase: path.join(folder, "a"),
      onSpawn: (pid) => pids.push(pid),
    });
    expect(pids.length).toBeGreaterThan(0);
  });
});
