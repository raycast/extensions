import { writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { which } from "../../src/lib/shell/which";
import { runJxa } from "../../src/lib/native/jxa";
import {
  addBorder,
  audioBitrate,
  compressVideo,
  contactSheet,
  cropToRatio,
  extractArtwork,
  extractFrames,
  flipImage,
  imageMetadata,
  imagePalette,
  imageSize,
  mediaInfo,
  removeAudioTrack,
  removeLocation,
  rotateImage,
  splitMedia,
  thumbnail,
  trimMedia,
  watermarkImage,
  normalizeAudio,
  waveform,
  mergeMedia,
  codecName,
} from "../../src/lib/media/kit";
import { MAKE_TEST_VIDEO, MUX_TEST } from "../../src/lib/media/scripts";
import { handlers, tempDir } from "../helpers";

const ctx = () => ({ handlers: handlers().handlers });
const created = (r: { status: string; path?: string }) => {
  if (r.status !== "created") throw new Error(`expected a created file, got ${r.status}`);
  return r.path as string;
};

async function makeWav(path: string, seconds = 2) {
  const sr = 44100;
  const n = sr * seconds;
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write("WAVE", 8);
  b.write("fmt ", 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) b.writeInt16LE(Math.round(Math.sin((i / sr) * 2 * Math.PI * 440) * 8000), 44 + i * 2);
  await writeFile(path, b);
  return path;
}

async function makeVideo(dir: string, name = "clip.mov", seconds = 2, withAudio = false) {
  const silent = join(dir, withAudio ? "silent.mov" : name);
  await runJxa(MAKE_TEST_VIDEO, { output: silent, seconds, fps: 10, width: 64, height: 48 });
  if (!withAudio) return silent;
  const out = join(dir, name);
  await runJxa(MUX_TEST, { video: silent, audio: await makeWav(join(dir, "tone.wav"), seconds), output: out });
  return out;
}

/** A 200×100 PNG: left half red, right half blue. With gps, a JPEG carrying a location. */
async function makeImage(path: string, gps = false) {
  await runJxa(
    `ObjC.import("AppKit"); ObjC.import("ImageIO");
    function main(i) {
      const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, 200, 100, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
      const red = $.NSColor.colorWithDeviceRedGreenBlueAlpha(1, 0, 0, 1), blue = $.NSColor.colorWithDeviceRedGreenBlueAlpha(0, 0, 1, 1);
      for (let y = 0; y < 100; y++) for (let x = 0; x < 200; x++) rep.setColorAtXY(x < 100 ? red : blue, x, y);
      if (!i.gps) { rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $()).writeToFileAtomically(i.out, false); return true; }
      const dest = $.CGImageDestinationCreateWithURL($.NSURL.fileURLWithPath(i.out), $("public.jpeg"), 1, $());
      const props = $.NSMutableDictionary.dictionary;
      const g = $.NSMutableDictionary.dictionary;
      g.setObjectForKey($(52.37), $("Latitude")); g.setObjectForKey($("N"), $("LatitudeRef"));
      g.setObjectForKey($(4.89), $("Longitude")); g.setObjectForKey($("E"), $("LongitudeRef"));
      props.setObjectForKey(g, $("{GPS}"));
      const t = $.NSMutableDictionary.dictionary; t.setObjectForKey($("FileKit Cam"), $("Model"));
      props.setObjectForKey(t, $("{TIFF}"));
      $.CGImageDestinationAddImage(dest, rep.CGImage, props);
      $.CGImageDestinationFinalize(dest);
      return true;
    }`,
    { out: path, gps },
  );
  return path;
}

describe("image tools", () => {
  it("rotates, flips, crops, borders and thumbnails into new files", async () => {
    const dir = await tempDir();
    const img = await makeImage(join(dir, "pic.png"));
    expect(await imageSize(created(await rotateImage(img, 90, ctx())))).toEqual({ width: 100, height: 200 });
    expect(await imageSize(created(await flipImage(img, "horizontal", ctx())))).toEqual({ width: 200, height: 100 });
    const square = created(await cropToRatio(img, 1, 1, ctx()));
    expect(square).toBe(join(dir, "pic (1x1).png"));
    expect(await imageSize(square)).toEqual({ width: 100, height: 100 });
    expect(await imageSize(created(await addBorder(img, 10, "#ffffff", ctx())))).toEqual({ width: 220, height: 120 });
    await expect(addBorder(img, 10, "white", ctx())).rejects.toThrow(/color/);
    const thumb = created(await thumbnail(img, 50, ctx()));
    expect(thumb).toBe(join(dir, "pic (50px).jpg"));
    expect(await imageSize(thumb)).toEqual({ width: 50, height: 25 });
  });

  it("finds the dominant colors", async () => {
    const dir = await tempDir();
    const palette = await imagePalette(await makeImage(join(dir, "p.png")), 2);
    const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const sorted = palette.map((c) => channels(c.hex)).sort((a, b) => b[0] - a[0]);
    // Color management may shift a channel by a step or two.
    for (const [got, want] of [
      [sorted[0], [255, 0, 0]],
      [sorted[1], [0, 0, 255]],
    ]) {
      got.forEach((v, i) => expect(Math.abs(v - want[i])).toBeLessThanOrEqual(3));
    }
    expect(palette[0].share).toBeCloseTo(0.5, 1);
  });

  it("reads location and removes only that", async () => {
    const dir = await tempDir();
    const photo = await makeImage(join(dir, "photo.jpg"), true);
    const [meta] = await imageMetadata([photo]);
    expect(meta).toMatchObject({ width: 200, height: 100, model: "FileKit Cam" });
    expect(meta.latitude).toBeCloseTo(52.37);
    expect(meta.groups).toContain("GPS");
    const clean = created(await removeLocation(photo, ctx()));
    const [after] = await imageMetadata([clean]);
    expect(after.latitude).toBeUndefined();
    expect(after.groups).not.toContain("GPS");
    expect(after.model).toBe("FileKit Cam");
  });

  it("makes contact sheets and watermarks", async () => {
    const dir = await tempDir();
    const a = await makeImage(join(dir, "a.png"));
    const b = await makeImage(join(dir, "b.png"));
    const sheet = created(await contactSheet([a, b, a], ctx(), { columns: 2, cell: 100, gap: 10 }));
    expect(sheet).toBe(join(dir, "Contact Sheet.png"));
    expect(await imageSize(sheet)).toEqual({ width: 230, height: 286 });
    const wm = created(await watermarkImage(a, { text: "© FileKit" }, 85, ctx()));
    expect(await imageSize(wm)).toEqual({ width: 200, height: 100 });
    await expect(watermarkImage(a, { text: " " }, 85, ctx())).rejects.toThrow(/text/);
  });
});

describe("video and audio", () => {
  it("reads tracks and codecs", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    const clip = await makeVideo(dir, "clip.mov", 2, true);
    const info = await mediaInfo(clip);
    expect(info.duration).toBeCloseTo(2, 0);
    const video = info.tracks.find((t) => t.type === "video");
    expect(video).toMatchObject({ codec: "avc1", width: 64, height: 48, fps: 10 });
    expect(codecName("avc1")).toBe("H.264");
    expect(info.tracks.some((t) => t.type === "audio")).toBe(true);
    await expect(mediaInfo(join(dir, "nope.mov"))).rejects.toThrow();
  });

  it("trims, splits and removes audio without re-encoding video", { timeout: 120_000 }, async () => {
    const dir = await tempDir();
    const clip = await makeVideo(dir, "clip.mov", 4, true);
    const trimmed = created(await trimMedia(clip, 1, 3, ctx()));
    expect(trimmed).toBe(join(dir, "clip (1s-3s).mov"));
    expect((await mediaInfo(trimmed)).duration).toBeCloseTo(2, 0);
    await expect(trimMedia(clip, 3, 1, ctx())).rejects.toThrow(/after the start/);
    const parts = created(
      await splitMedia(
        clip,
        [
          [0, 2],
          [2, 4],
        ],
        ctx(),
      ),
    );
    expect((await readdir(parts)).sort()).toEqual(["clip 1.mov", "clip 2.mov"]);
    const silent = created(await removeAudioTrack(clip, ctx()));
    const tracks = (await mediaInfo(silent)).tracks;
    expect(tracks.map((t) => t.type)).toEqual(["video"]);
  });

  it("extracts frames and re-encodes with presets", { timeout: 120_000 }, async () => {
    const dir = await tempDir();
    const clip = await makeVideo(dir, "v.mp4", 2);
    const one = created(await extractFrames(clip, [1], ctx()));
    expect(one).toBe(join(dir, "v (1s).png"));
    expect(await imageSize(one)).toEqual({ width: 64, height: 48 });
    const folder = created(await extractFrames(clip, [0.2, 0.8, 1.5], ctx(), { format: "jpeg" }));
    expect((await readdir(folder)).sort()).toEqual(["v 1.jpg", "v 2.jpg", "v 3.jpg"]);
    const small = created(await compressVideo(clip, "AVAssetExportPreset640x480", ctx()));
    expect(small).toBe(join(dir, "v (480p).mp4"));
    expect((await mediaInfo(small)).duration).toBeCloseTo(2, 0);
  });

  it("trims and re-encodes audio, and reports missing artwork", { timeout: 120_000 }, async () => {
    const dir = await tempDir();
    const wav = await makeWav(join(dir, "tone.wav"), 3);
    const cut = created(await trimMedia(wav, 0.5, 2.5, ctx()));
    expect(cut).toBe(join(dir, "tone (1s-3s).m4a"));
    expect((await mediaInfo(cut)).tracks[0]).toMatchObject({ type: "audio", codec: "aac" });
    const aac = created(await audioBitrate(wav, 64, ctx()));
    expect(aac).toBe(join(dir, "tone (64 kbps).m4a"));
    await expect(extractArtwork(cut, ctx())).rejects.toThrow(/no artwork/);
  });

  it("explains when ffmpeg is needed", async () => {
    const dir = await tempDir();
    const wav = await makeWav(join(dir, "t.wav"), 1);
    await expect(normalizeAudio(wav, undefined, ctx())).rejects.toThrow(/ffmpeg/);
    await expect(mergeMedia([wav, wav], undefined, ctx())).rejects.toThrow(/ffmpeg/);
  });

  it("uses ffmpeg when it's installed", { timeout: 120_000 }, async (t) => {
    const ffmpeg = await which("ffmpeg");
    if (!ffmpeg) t.skip();
    const dir = await tempDir();
    const wav = await makeWav(join(dir, "t.wav"), 2);
    expect(created(await normalizeAudio(wav, ffmpeg, ctx()))).toBe(join(dir, "t (normalized).m4a"));
    expect(created(await waveform(wav, ffmpeg, ctx()))).toBe(join(dir, "t (waveform).png"));
    expect(created(await mergeMedia([wav, wav], ffmpeg, ctx()))).toBe(join(dir, "t (merged).m4a"));
  });
});

describe("media presets", () => {
  it("run the saved operation on matching files and survive a backup", async () => {
    const { runMediaOp, appliesTo, describePreset, newPreset, validatePresets } =
      await import("../../src/lib/media/presets");
    const { parseBundle, serializeBundle } = await import("../../src/lib/settings/bundle");
    const dir = await tempDir();
    const img = await makeImage(join(dir, "pic.png"));
    const preset = newPreset("Square", "image-ratio", { rw: 1, rh: 1 });
    expect(describePreset(preset)).toBe("Crop to Ratio · 1 · 1");
    expect(appliesTo("image-ratio", img)).toBe(true);
    expect(appliesTo("video-compress", img)).toBe(false);
    const out = created(await runMediaOp(preset.op, preset.params, img, ctx()));
    expect(await imageSize(out)).toEqual({ width: 100, height: 100 });
    for (const [op, params] of [
      ["image-rotate", { degrees: 180 }],
      ["image-flip", { direction: "vertical" }],
      ["image-border", { px: 5 }],
      ["image-thumbnail", { size: 40, format: "png" }],
      ["image-watermark", { text: "x" }],
    ] as const) {
      expect((await runMediaOp(op, params, img, ctx())).status).toBe("created");
    }
    await expect(runMediaOp("image-rotate", { degrees: 45 }, img, ctx())).rejects.toThrow(/90, 180 or 270/);
    expect(validatePresets([preset, { ...preset, op: "nope" }])).toEqual([preset]);
    const parts = {
      templates: [],
      scaffolds: [],
      workflows: [],
      favoriteFolders: [],
      typeUsage: { favorites: [], recents: [] },
      organizeRules: [],
      mediaPresets: [preset],
    };
    expect(parseBundle(serializeBundle(parts)).parts.mediaPresets).toEqual([preset]);
  });
});
