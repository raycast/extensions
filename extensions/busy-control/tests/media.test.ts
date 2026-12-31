import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  APPLICATION,
  clearDisplay,
  parseSeconds,
  parseText,
  playSound,
  sendAnimation,
  sendText,
  stopSound,
} from "../src/services/media";
import { extractWaveSamples, fitToDisplay, prepareImage, prepareSound } from "../src/utils/convert";
import { frameToPng } from "../src/utils/png";
import { MockBar } from "./mock-bar";

let bar: MockBar;
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "busy-control-test-"));
  bar = await new MockBar().start();
  bar
    .on("DELETE display/draw", { status: 400, body: { error: "not displaying anything" } })
    .on("DELETE audio/play", { status: 410, body: { error: "Not playing" } })
    .on("DELETE assets/upload")
    .on("POST assets/upload")
    .on("POST display/draw")
    .on("POST audio/play");
});
afterEach(async () => {
  await bar.stop();
  await rm(folder, { recursive: true, force: true });
});

const lastJson = () => JSON.parse(bar.requests.at(-1)?.body.toString() ?? "");
const text = { font: "normal", color: "#FF0000", duration: 5 } as const;

describe("send content", () => {
  it("centers short text and scrolls long text", async () => {
    await sendText(bar.api(), { ...text, text: "Hello" });
    expect(lastJson()).toMatchObject({
      application_name: APPLICATION,
      elements: [{ type: "text", text: "Hello", color: "#FF0000FF", timeout: 5, align: "center" }],
    });
    expect(lastJson().elements[0]).not.toHaveProperty("scroll_rate");
    await sendText(bar.api(), { ...text, text: "A message that does not fit" });
    expect(lastJson().elements[0]).toMatchObject({ width: 72, scroll_rate: expect.any(Number) });
  });

  it("explains a conflict with an active session", async () => {
    bar.on("POST display/draw", { status: 409, body: { error: "Priority" } });
    await expect(sendText(bar.api(), { ...text, text: "Hello" })).rejects.toThrow("Stop the active BUSY session");
  });

  it("clears the display before a draw, because an element cannot change its type", async () => {
    await sendAnimation(bar.api(), { stock: "shared/animations/flow_72x16.anim" }, 0);
    expect(bar.calls()).toEqual([`DELETE display/draw?application_name=${APPLICATION}`, "POST display/draw"]);
  });

  it("replaces the previous upload and plays the new file", async () => {
    const file = join(folder, "tone.snd");
    await writeFile(file, Buffer.from([1, 2, 3, 4]));
    await playSound(bar.api(), { file });
    const upload = bar.requests.find(
      (request) => request.path.startsWith("assets/upload") && request.method === "POST",
    );
    expect(upload?.body).toEqual(Buffer.from([1, 2, 3, 4]));
    expect(upload?.path).toContain(`file=${lastJson().path}`);
    expect(bar.calls().findIndex((call) => call.startsWith("DELETE assets"))).toBeLessThan(
      bar.calls().findIndex((call) => call.startsWith("POST assets")),
    );
    expect(bar.calls().some((call) => call.startsWith("DELETE display"))).toBe(false);
  });

  it("reports when there is nothing to stop or clear, and when another app blocks the clear", async () => {
    await expect(stopSound(bar.api())).resolves.toBe(false);
    await expect(clearDisplay(bar.api())).resolves.toBe(false);
    bar.on("DELETE display/draw", { status: 409, body: { error: "Display is held" } });
    await expect(clearDisplay(bar.api())).rejects.toMatchObject({ kind: "conflict" });
  });
});

describe("input validation", () => {
  it("changes typographic characters and rejects characters without a glyph", () => {
    expect(parseText(" It\u2019s\n\u201Cok\u201D \u2014 wait\u2026 ")).toBe('It\'s "ok" - wait...');
    for (const input of ["", "  ", "caf\u00E9", "\u{1F600}", "x".repeat(201)]) expect(() => parseText(input)).toThrow();
  });

  it("validates seconds", () => {
    expect([parseSeconds("0"), parseSeconds("30")]).toEqual([0, 30]);
    for (const input of ["", "-1", "1.5", "86401"]) expect(() => parseSeconds(input)).toThrow();
  });

  it("rejects missing, empty, and unsupported files before it contacts the device", async () => {
    const empty = join(folder, "empty.png");
    await writeFile(empty, "");
    await expect(prepareImage(join(folder, "missing.png"))).rejects.toThrow("not found");
    await expect(prepareImage(empty)).rejects.toThrow("empty");
    await expect(prepareImage(join(folder, "file.pdf"))).rejects.toThrow("file types");
    const long = join(folder, "long.snd");
    await writeFile(long, Buffer.alloc(16 * 44_100 * 2));
    await expect(prepareSound(long)).rejects.toThrow("15 seconds");
  });
});

describe("conversion", () => {
  it("fits images to the display without enlarging them", () => {
    expect(fitToDisplay(600, 300)).toEqual({ width: 32, height: 16 });
    expect(fitToDisplay(1440, 16)).toEqual({ width: 72, height: 1 });
    expect(fitToDisplay(8, 8)).toEqual({ width: 8, height: 8 });
  });

  it("finds the samples after other WAVE chunks", () => {
    const chunk = (id: string, data: number[]) => {
      const size = Buffer.alloc(4);
      size.writeUInt32LE(data.length);
      return Buffer.concat([Buffer.from(id), size, Buffer.from(data), Buffer.alloc(data.length % 2)]);
    };
    const wave = Buffer.concat([
      Buffer.from("RIFF\0\0\0\0WAVE"),
      chunk("FLLR", [9, 9, 9]),
      chunk("data", [1, 2, 3, 4]),
    ]);
    expect(extractWaveSamples(wave)).toEqual(Buffer.from([1, 2, 3, 4]));
    expect(() => extractWaveSamples(Buffer.from("not a wave file"))).toThrow();
  });

  it.runIf(process.platform === "darwin")("converts a short sound and rejects a long one", async () => {
    const wave = (seconds: number) => {
      const rate = 8000;
      const header = Buffer.alloc(44);
      header.write("RIFF", 0);
      header.writeUInt32LE(36 + seconds * rate * 2, 4);
      header.write("WAVEfmt ", 8);
      header.writeUInt32LE(16, 16);
      header.writeUInt16LE(1, 20);
      header.writeUInt16LE(1, 22);
      header.writeUInt32LE(rate, 24);
      header.writeUInt32LE(rate * 2, 28);
      header.writeUInt16LE(2, 32);
      header.writeUInt16LE(16, 34);
      header.write("data", 36);
      header.writeUInt32LE(seconds * rate * 2, 40);
      return Buffer.concat([header, Buffer.alloc(seconds * rate * 2)]);
    };
    const file = join(folder, "sound.wav");
    await writeFile(file, wave(1));
    const { data } = await prepareSound(file);
    expect(data.length / 88_200).toBeCloseTo(1, 1);
    await writeFile(file, wave(16));
    await expect(prepareSound(file)).rejects.toThrow("15 seconds");
  });

  it.runIf(process.platform === "darwin")("converts a display image with sips", async () => {
    const source = join(folder, "frame.png");
    await writeFile(source, frameToPng(Buffer.alloc(3456, 200)));
    const { extension, data } = await prepareImage(source);
    expect(extension).toBe(".png");
    expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([72, 16]);
  });

  it.runIf(process.platform === "darwin")(
    "fits a rotated JPEG as a portrait without retaining orientation tags",
    async () => {
      const source = join(folder, "frame.png");
      const photo = join(folder, "photo.jpg");
      await writeFile(source, frameToPng(Buffer.alloc(8 * 6 * 3, 200), 8, 6));
      execFileSync("/usr/bin/sips", ["-s", "format", "jpeg", source, "--out", photo]);
      const jpeg = await readFile(photo);
      // EXIF APP1 segment with orientation 6 (90 degrees clockwise).
      const tag = Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000600000000000000", "hex");
      await writeFile(photo, Buffer.concat([jpeg.subarray(0, 2), tag, jpeg.subarray(2)]));
      const { data } = await prepareImage(photo);
      expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([12, 16]);
      expect(data.toString("latin1")).not.toMatch(/eXIf|iTXt/);
    },
  );
});
