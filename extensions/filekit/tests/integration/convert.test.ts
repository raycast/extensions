import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { parseSipsFormats, probeCapabilities } from "../../src/lib/convert/capabilities";
import { delimitedToJson, jsonToDelimited, jsonToYaml, yamlToJson } from "../../src/lib/convert/data";
import { htmlToMarkdown, markdownToHtmlDocument } from "../../src/lib/convert/document";
import { imagePropertyKeys } from "../../src/lib/convert/image";
import { progressFromLine } from "../../src/lib/convert/media";
import { commonConversions, conversionsFor, convertFile, outputNameFor } from "../../src/lib/convert/registry";
import type { Capabilities } from "../../src/lib/convert/types";
import { runFile } from "../../src/lib/shell/run";
import { handlers, tempDir } from "../helpers";

let caps: Capabilities;
const opts = { quality: 80 };
const h = () => handlers().handlers;

beforeAll(async () => {
  caps = await probeCapabilities([]);
});

/** Writes a JPEG that carries GPS and EXIF metadata, using ImageIO. */
async function jpegWithGps(path: string) {
  const script = `ObjC.import("Foundation"); ObjC.import("ImageIO"); ObjC.import("CoreGraphics");
function run(argv) {
  const cs = $.CGColorSpaceCreateDeviceRGB();
  const ctx = $.CGBitmapContextCreate($(), 64, 48, 8, 0, cs, 1);
  $.CGContextSetRGBFillColor(ctx, 0.2, 0.5, 0.9, 1);
  $.CGContextFillRect(ctx, $.CGRectMake(0, 0, 64, 48));
  const image = $.CGBitmapContextCreateImage(ctx);
  const dest = $.CGImageDestinationCreateWithURL($.NSURL.fileURLWithPath(argv[0]), $("public.jpeg"), 1, $());
  const props = $({
    "{GPS}": { Latitude: 52.37, LatitudeRef: "N", Longitude: 4.89, LongitudeRef: "E" },
    "{TIFF}": { Artist: "secret note", Make: "FileKitCam" },
  });
  $.CGImageDestinationAddImage(dest, image, props);
  $.CGImageDestinationFinalize(dest);
  return "ok";
}`;
  await runFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", script, path]);
}

/** A one-second silent 16-bit mono WAV. */
async function silentWav(path: string) {
  const rate = 44100;
  const data = Buffer.alloc(rate * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  await writeFile(path, Buffer.concat([header, data]));
}

describe("capabilities and registry", () => {
  it("parses sips --formats", () => {
    const parsed = parseSipsFormats(
      "Supported Formats:\n---\npublic.jpeg   jpeg  Writable\norg.webmproject.webp  webp  \ncom.microsoft.cur  --  \npublic.tiff  tiff  Writable\n",
    );
    expect([...parsed.write].sort()).toEqual(["jpe", "jpeg", "jpg", "tif", "tiff"]);
    expect(parsed.read.has("webp")).toBe(true);
    expect(parsed.read.has("--")).toBe(false);
  });

  it("finds the built-in tools on macOS", () => {
    expect(caps.tools.sips).toBe("/usr/bin/sips");
    expect(caps.tools.textutil).toBe("/usr/bin/textutil");
    expect(caps.sipsWrite.has("png")).toBe(true);
  });

  it("offers only conversions every selected file supports", () => {
    const fake: Capabilities = {
      sipsRead: new Set(["png", "jpg", "jpeg"]),
      sipsWrite: new Set(["png", "jpeg"]),
      tools: { sips: "/usr/bin/sips", osascript: "/usr/bin/osascript" },
    };
    const ids = commonConversions(["/a.png", "/b.jpg"], fake).map((c) => c.id);
    expect(ids).toContain("image:resize");
    expect(ids).not.toContain("image:png");
    expect(ids).not.toContain("image:jpg");
    expect(commonConversions(["/a.png", "/b.json"], fake)).toEqual([]);
    expect(commonConversions(["/Makefile"], fake)).toEqual([]);
  });

  it("prefers built-in tools and falls back to ffmpeg for other formats", () => {
    const withFfmpeg: Capabilities = {
      sipsRead: new Set(),
      sipsWrite: new Set(),
      tools: { avconvert: "/usr/bin/avconvert", ffmpeg: "/opt/homebrew/bin/ffmpeg" },
    };
    expect(conversionsFor("mov", withFfmpeg).get("video:mp4")?.converter.id).toBe("avconvert");
    expect(conversionsFor("mkv", withFfmpeg).get("video:mp4")?.converter.id).toBe("ffmpeg");
    expect(conversionsFor("mkv", { ...withFfmpeg, tools: { avconvert: "/usr/bin/avconvert" } }).size).toBe(0);
  });

  it("names outputs without touching the source name", () => {
    const resolved = conversionsFor("png", caps).get("image:resize")!;
    expect(outputNameFor("/x/photo.png", resolved.conversion, { maxDimension: 1600 })).toBe("photo (1600px).png");
    const strip = conversionsFor("jpg", caps).get("image:strip-metadata")!;
    expect(outputNameFor("/x/IMG_1.jpg", strip.conversion, {})).toBe("IMG_1 (no metadata).jpg");
  });

  it("parses ffmpeg progress", () => {
    expect(progressFromLine("out_time_us=5000000", 10)).toBe(0.5);
    expect(progressFromLine("out_time_ms=20000000", 10)).toBe(1);
    expect(progressFromLine("frame=10", 10)).toBeUndefined();
  });
});

describe("images", () => {
  it("converts PNG to JPEG and resizes", async () => {
    const dir = await tempDir();
    await jpegWithGps(join(dir, "src.jpg"));
    const png = await convertFile(join(dir, "src.jpg"), "image:png", opts, caps, h());
    expect(png.path).toBe(join(dir, "src.png"));
    const jpg = await convertFile(png.path, "image:jpg", opts, caps, h());
    expect(jpg.path).toBe(join(dir, "src 2.jpg"));
    const resized = await convertFile(png.path, "image:resize", { ...opts, maxDimension: 32 }, caps, h());
    expect(resized.path).toBe(join(dir, "src (32px).png"));
    const { stdout } = await runFile("/usr/bin/sips", ["-g", "pixelWidth", resized.path]);
    expect(stdout).toMatch(/pixelWidth: 32/);
    expect((await readdir(dir)).filter((n) => n.startsWith(".filekit"))).toEqual([]);
  });

  it("removes GPS and EXIF metadata", async () => {
    const dir = await tempDir();
    await jpegWithGps(join(dir, "photo.jpg"));
    const before = await imagePropertyKeys(join(dir, "photo.jpg"));
    expect((await readFile(join(dir, "photo.jpg"))).includes("secret note")).toBe(true);
    const clean = await convertFile(join(dir, "photo.jpg"), "image:strip-metadata", opts, caps, h());
    const after = await imagePropertyKeys(clean.path);
    expect((await readFile(clean.path)).includes("secret note")).toBe(false);
    expect(before).toContain("{GPS}");
    expect(after).not.toContain("{GPS}");
  });
});

describe("documents", () => {
  it("renders Markdown to a full HTML document and back", async () => {
    const html = markdownToHtmlDocument("# Hello <World>\n\n- a\n- b\n\n```js\nx()\n```\n", "fallback");
    expect(html).toContain("<title>Hello &lt;World&gt;</title>");
    expect(html).toContain("<li>a</li>");
    expect(
      htmlToMarkdown("<h2>Title</h2><p>Some <strong>bold</strong> <script>alert(1)</script></p><ul><li>x</li></ul>"),
    ).toBe("## Title\n\nSome **bold**\n\n-   x\n");
  });

  it("converts with textutil: Markdown → Word, Word → Markdown, text → RTF", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "notes.md"), "# Plan\n\nShip **v1.3**.\n");
    const docx = await convertFile(join(dir, "notes.md"), "doc:docx", opts, caps, h());
    expect((await stat(docx.path)).size).toBeGreaterThan(1000);
    const back = await convertFile(docx.path, "doc:md", opts, caps, h());
    expect(back.path).toBe(join(dir, "notes 2.md"));
    expect(await readFile(back.path, "utf8")).toMatch(/Ship \*\*v1\.3\*\*/);
    await writeFile(join(dir, "-dash.txt"), "plain");
    const rtf = await convertFile(join(dir, "-dash.txt"), "doc:rtf", opts, caps, h());
    expect(await readFile(rtf.path, "utf8")).toMatch(/^\{\\rtf1/);
  });
});

describe("data", () => {
  it("converts JSON ↔ YAML", () => {
    expect(jsonToYaml('{"a":[1,2],"b":{"c":"d"}}')).toBe("a:\n  - 1\n  - 2\nb:\n  c: d\n");
    expect(JSON.parse(yamlToJson("a: 1\n---\nb: 2\n"))).toEqual([{ a: 1 }, { b: 2 }]);
    expect(() => yamlToJson("a: [1,\n")).toThrow();
  });

  it("converts CSV ↔ JSON with a union of columns", () => {
    expect(JSON.parse(delimitedToJson("\uFEFFname,age\nAda,36\n\nLin,\n", ","))).toEqual([
      { name: "Ada", age: "36" },
      { name: "Lin", age: "" },
    ]);
    expect(jsonToDelimited('[{"a":1},{"b":"x,y"},{"a":2,"c":{"d":1}}]', ",")).toBe(
      'a,b,c\n1,,\n,"x,y",\n2,,"{""d"":1}"\n',
    );
    expect(() => jsonToDelimited('{"a":1}', ",")).toThrow(/array/);
  });

  it("writes converted data next to the source", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "config.yml"), "name: kit\n");
    const out = await convertFile(join(dir, "config.yml"), "data:json", opts, caps, h());
    expect(JSON.parse(await readFile(out.path, "utf8"))).toEqual({ name: "kit" });
    await writeFile(join(dir, "bad.json"), "{nope");
    await expect(convertFile(join(dir, "bad.json"), "data:yaml", opts, caps, h())).rejects.toMatchObject({
      code: "not-supported",
    });
    expect((await readdir(dir)).sort()).toEqual(["bad.json", "config.json", "config.yml"]);
  });
});

describe("audio", () => {
  it("converts WAV to M4A and FLAC with afconvert", async () => {
    const dir = await tempDir();
    await silentWav(join(dir, "tone.wav"));
    const m4a = await convertFile(join(dir, "tone.wav"), "audio:m4a", opts, caps, h());
    const flac = await convertFile(join(dir, "tone.wav"), "audio:flac", opts, caps, h());
    expect((await stat(m4a.path)).size).toBeGreaterThan(0);
    expect((await readFile(flac.path)).subarray(0, 4).toString()).toBe("fLaC");
  });
});
