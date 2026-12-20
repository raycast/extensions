// tests/live-progress.test.ts
import { describe, it, expect } from "vitest";
import { RecordingMeter, parseFfmpegStats, parseLiveProgress, parseWaitLine } from "../src/lib/live";
import { PROGRESS_TAG } from "../src/lib/progress";

describe("parseFfmpegStats", () => {
  it("reads a video line as ffmpeg 9 prints it", () => {
    expect(
      parseFfmpegStats(
        "frame=  612 fps= 15 q=-1.0 size=     512KiB time=00:00:40.03 bitrate= 104.8kbits/s speed=1.58x elapsed=0:00:25.31",
      ),
    ).toEqual({ bytes: 512 * 1024, seconds: 40.03, bitrate: 104_800 });
  });
  it("reads an audio line, hours, and the final Lsize line", () => {
    expect(parseFfmpegStats("size=   22KiB time=01:02:03.50 bitrate=  89.5kbits/s speed=1x")).toEqual({
      bytes: 22 * 1024,
      seconds: 3723.5,
      bitrate: 89_500,
    });
    expect(
      parseFfmpegStats("frame=75 fps=0.0 q=-1.0 Lsize=      58KiB time=00:00:03.00 bitrate= 159.4kbits/s")?.bytes,
    ).toBe(58 * 1024);
  });
  it("reads older units", () => {
    expect(parseFfmpegStats("size=    1024kB time=00:00:10.00 bitrate= 838.9kbits/s")?.bytes).toBe(1024 * 1024);
    expect(parseFfmpegStats("size=       2MiB time=00:00:10.00 bitrate=N/A")).toEqual({
      bytes: 2 * 1024 * 1024,
      seconds: 10,
      bitrate: undefined,
    });
  });
  it("leaves out what is N/A, and never mistakes elapsed= for time=", () => {
    expect(
      parseFfmpegStats("frame=0 fps=0.0 q=0.0 size=N/A time=N/A bitrate=N/A speed=N/A elapsed=0:00:00.01"),
    ).toEqual({});
  });
  it("is undefined for any other line", () => {
    expect(parseFfmpegStats("[hls @ 0x1] Opening 'https://…' for reading")).toBeUndefined();
    expect(parseFfmpegStats("[download] Destination: /out/x.mp4")).toBeUndefined();
    expect(parseFfmpegStats("")).toBeUndefined();
  });
});

describe("parseLiveProgress", () => {
  const line = (...fields: (string | number)[]) => `${PROGRESS_TAG}${fields.join(":")}`;
  it("reads a from-start fragment line", () => {
    expect(parseLiveProgress(line(123456, "NA", "NA", 50000.5, "NA", 12, 16977, 5.0, 1, 128.3))).toEqual({
      stream: 1,
      bytes: 123456,
      fragments: 12,
      fragmentSeconds: 5,
      tbr: 128.3,
    });
  });
  it("reads a single stream without an index or a fragment duration", () => {
    expect(parseLiveProgress(line(1000, "NA", "NA", "NA", "NA", "NA", "NA", "NA", "NA", "NA"))).toEqual({
      stream: 0,
      bytes: 1000,
      fragments: undefined,
      fragmentSeconds: undefined,
      tbr: undefined,
    });
  });
  it("reads the line number yt-dlp puts before each of two streams fetched side by side", () => {
    // `BreaklineStatusPrinter._add_line_number`: `2: ` for the second stream.
    expect(parseLiveProgress(`2: ${line(5000, "NA", "NA", 1, "NA", 3, 16977, 5, 1, 128)}`)).toEqual({
      stream: 1,
      bytes: 5000,
      fragments: 3,
      fragmentSeconds: 5,
      tbr: 128,
    });
    // Without progress_idx the line number tells the stream.
    expect(parseLiveProgress(`2: ${line(5000, "NA", "NA", 1, "NA", 3, 16977, 5, "NA", 128)}`)?.stream).toBe(1);
  });
  it("is undefined for today's shorter line and for any other line", () => {
    expect(parseLiveProgress(line(1, 2, "NA", 3, 4))).toBeUndefined();
    expect(parseLiveProgress("[download] Destination: x")).toBeUndefined();
  });
});

describe("parseWaitLine", () => {
  it("reads when yt-dlp will look again", () => {
    expect(parseWaitLine("[wait] Waiting for 01:02:03 - Press Ctrl+C to try now", 1_000)).toEqual({
      kind: "wait",
      startsAt: 1_000 + 3723_000,
    });
  });
  it("tells the countdown and the end of a wait apart", () => {
    expect(parseWaitLine("[wait] Remaining time until next attempt: 00:01:59   ", 0)).toEqual({ kind: "tick" });
    expect(parseWaitLine("[wait] Wait period ended; Re-extracting data", 0)).toEqual({ kind: "ended" });
    expect(parseWaitLine("[download] Destination: x", 0)).toBeUndefined();
  });
});

describe("RecordingMeter", () => {
  it("takes ffmpeg's clock and size as they are", () => {
    const meter = new RecordingMeter();
    meter.ffmpeg({ bytes: 1000, seconds: 4, bitrate: 2000 });
    expect(meter.reading()).toEqual({ bytes: 1000, seconds: 4, bitrate: 2000 });
    // A line without a clock keeps the last one.
    meter.ffmpeg({ bytes: 1500 });
    expect(meter.reading()).toEqual({ bytes: 1500, seconds: 4, bitrate: 2000 });
  });
  it("measures a from-start recording by its finished fragments, the longer stream counting", () => {
    const meter = new RecordingMeter();
    meter.fragments({ stream: 0, bytes: 900_000, fragments: 10, fragmentSeconds: 5, tbr: 700 });
    meter.fragments({ stream: 1, bytes: 100_000, fragments: 7, fragmentSeconds: 5, tbr: 128 });
    const r = meter.reading();
    expect(r.seconds).toBe(50);
    expect(r.bytes).toBe(1_000_000);
    // Bits per second over the recorded content.
    expect(r.bitrate).toBe(160_000);
  });
  it("never measures less than before: a stream's last line, once it is finished, has no fragment count", () => {
    const meter = new RecordingMeter();
    meter.fragments({ stream: 0, bytes: 400_000, fragments: 12, fragmentSeconds: 5, tbr: 100 });
    meter.fragments({ stream: 0, bytes: 410_000, fragments: undefined, fragmentSeconds: 5, tbr: 100 });
    expect(meter.reading()).toEqual({ bytes: 410_000, seconds: 60, bitrate: Math.round((410_000 * 8) / 60) });
  });
  it("falls back to bytes over the stream's bitrate when fragments carry no duration", () => {
    const meter = new RecordingMeter();
    meter.fragments({ stream: 0, bytes: 125_000, fragments: 3, fragmentSeconds: undefined, tbr: 100 });
    expect(meter.reading().seconds).toBe(10);
  });
  it("has no clock while nothing tells one", () => {
    const meter = new RecordingMeter();
    meter.fragments({ stream: 0, bytes: 1, fragments: undefined, fragmentSeconds: undefined, tbr: undefined });
    expect(meter.reading()).toEqual({ bytes: 1, seconds: undefined, bitrate: undefined });
  });
});
