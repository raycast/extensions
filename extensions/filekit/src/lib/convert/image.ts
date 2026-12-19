import { runFile } from "../shell/run";
import type { Capabilities, Conversion, Converter } from "./types";

/** Formats offered as image outputs, in menu order, when sips can write them. */
const IMAGE_OUTPUTS: { ext: string; sipsFormat: string; label: string; lossy?: boolean }[] = [
  { ext: "png", sipsFormat: "png", label: "PNG" },
  { ext: "jpg", sipsFormat: "jpeg", label: "JPEG", lossy: true },
  { ext: "heic", sipsFormat: "heic", label: "HEIC", lossy: true },
  { ext: "avif", sipsFormat: "avif", label: "AVIF", lossy: true },
  { ext: "tiff", sipsFormat: "tiff", label: "TIFF" },
  { ext: "gif", sipsFormat: "gif", label: "GIF" },
  { ext: "bmp", sipsFormat: "bmp", label: "BMP" },
  { ext: "pdf", sipsFormat: "pdf", label: "PDF" },
];

const SAME_FORMAT: Record<string, string> = { jpg: "jpeg", jpe: "jpeg", tif: "tiff", heif: "heic" };
const canonical = (ext: string) => SAME_FORMAT[ext] ?? ext;

/** Images that sips reads but that are documents or camera RAW are still fine inputs. PDFs are excluded as inputs. */
function isImageInput(ext: string, caps: Capabilities): boolean {
  return caps.sipsRead.has(ext) && ext !== "pdf";
}

const LOSSY = new Set(["jpg", "jpeg", "jpe", "heic", "heif", "avif"]);
/** ImageIO can re-encode these in place (same format) for metadata removal and optimisation. */
const REENCODABLE = new Set(["jpg", "jpeg", "jpe", "png", "heic", "heif", "tif", "tiff", "avif"]);

export const sipsConverter: Converter = {
  id: "sips",
  name: "sips (built in)",
  inputExtensions: [],
  outputExtensions: IMAGE_OUTPUTS.map((o) => o.ext),
  isAvailable: (caps) => Boolean(caps.tools.sips),
  conversions(ext, caps) {
    if (!isImageInput(ext, caps)) {
      return [];
    }
    const formats: Conversion[] = IMAGE_OUTPUTS.filter(
      (o) =>
        caps.sipsWrite.has(o.sipsFormat) &&
        canonical(o.sipsFormat) !== canonical(ext) &&
        canonical(o.ext) !== canonical(ext),
    ).map((o) => ({ id: `image:${o.ext}`, label: o.label, group: "Image", outputExtension: o.ext, via: "sips" }));
    return [
      ...formats,
      {
        id: "image:resize",
        label: "Resize…",
        group: "Image Tools",
        outputExtension: "same",
        needsDimension: true,
        via: "sips",
      },
    ];
  },
  async convert(input, output, conversion, options, caps) {
    const sips = caps.tools.sips as string;
    if (conversion.id === "image:resize") {
      const size = Math.max(1, Math.round(options.maxDimension ?? 1600));
      await runFile(sips, ["-Z", String(size), input, "--out", output], { signal: options.signal, timeoutMs: 120_000 });
      return;
    }
    const target = IMAGE_OUTPUTS.find((o) => `image:${o.ext}` === conversion.id);
    if (!target) {
      throw new Error(`Unknown image conversion ${conversion.id}`);
    }
    const quality = target.lossy
      ? ["-s", "formatOptions", String(Math.min(100, Math.max(1, Math.round(options.quality))))]
      : [];
    await runFile(sips, ["-s", "format", target.sipsFormat, ...quality, input, "--out", output], {
      signal: options.signal,
      timeoutMs: 120_000,
    });
  },
};

/**
 * Re-encodes an image with ImageIO, writing only pixels (and orientation), so EXIF, GPS, IPTC and
 * XMP metadata are dropped. Quality applies to lossy formats. Runs as JXA through osascript.
 */
export const REENCODE_SCRIPT = `ObjC.import("Foundation");
ObjC.import("ImageIO");
ObjC.import("CoreGraphics");
function run(argv) {
  const input = argv[0], output = argv[1], quality = parseFloat(argv[2]);
  const src = $.CGImageSourceCreateWithURL($.NSURL.fileURLWithPath(input), $());
  if (!src) throw new Error("Can't read the image");
  const count = $.CGImageSourceGetCount(src);
  if (count < 1) throw new Error("Can't read the image");
  const type = $.CGImageSourceGetType(src);
  const dest = $.CGImageDestinationCreateWithURL($.NSURL.fileURLWithPath(output), type, count, $());
  if (!dest) throw new Error("Can't write this image type");
  for (let i = 0; i < count; i++) {
    const image = $.CGImageSourceCreateImageAtIndex(src, i, $());
    const props = $.NSMutableDictionary.alloc.init;
    if (quality > 0) props.setObjectForKey($(quality), $.kCGImageDestinationLossyCompressionQuality);
    const sourceProps = ObjC.castRefToObject($.CGImageSourceCopyPropertiesAtIndex(src, i, $()));
    if (sourceProps && !sourceProps.isNil()) {
      const orientation = sourceProps.objectForKey($.kCGImagePropertyOrientation);
      if (orientation && !orientation.isNil()) props.setObjectForKey(orientation, $.kCGImagePropertyOrientation);
    }
    $.CGImageDestinationAddImage(dest, image, props);
  }
  if (!$.CGImageDestinationFinalize(dest)) throw new Error("Couldn't write the image");
  return "ok";
}`;

export const imageIOConverter: Converter = {
  id: "imageio",
  name: "ImageIO (built in)",
  inputExtensions: [...REENCODABLE],
  outputExtensions: ["same"],
  isAvailable: (caps) => Boolean(caps.tools.osascript),
  conversions(ext) {
    if (!REENCODABLE.has(ext)) {
      return [];
    }
    const result: Conversion[] = [
      {
        id: "image:strip-metadata",
        label: "Remove Metadata",
        group: "Image Tools",
        outputExtension: "same",
        nameSuffix: " (no metadata)",
        via: "ImageIO",
      },
    ];
    if (LOSSY.has(ext)) {
      result.push({
        id: "image:optimize",
        label: "Optimize (smaller file)",
        group: "Image Tools",
        outputExtension: "same",
        nameSuffix: " (optimized)",
        via: "ImageIO",
      });
    }
    return result;
  },
  async convert(input, output, conversion, options) {
    // Removing metadata keeps quality high; optimising uses the chosen quality.
    const quality = conversion.id === "image:optimize" ? options.quality / 100 : 0.95;
    await runFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", REENCODE_SCRIPT, input, output, String(quality)], {
      signal: options.signal,
      timeoutMs: 120_000,
    });
  },
};

export const webpConverter: Converter = {
  id: "webp",
  name: "cwebp / dwebp",
  inputExtensions: ["png", "jpg", "jpeg", "tif", "tiff", "webp"],
  outputExtensions: ["webp", "png"],
  isAvailable: (caps) => Boolean(caps.tools.cwebp || caps.tools.dwebp),
  conversions(ext, caps) {
    if (ext === "webp") {
      return caps.tools.dwebp
        ? [{ id: "image:png", label: "PNG", group: "Image", outputExtension: "png", via: "dwebp" }]
        : [];
    }
    return caps.tools.cwebp && ["png", "jpg", "jpeg", "tif", "tiff"].includes(ext)
      ? [{ id: "image:webp", label: "WebP", group: "Image", outputExtension: "webp", via: "cwebp" }]
      : [];
  },
  async convert(input, output, conversion, options, caps) {
    if (conversion.id === "image:webp") {
      await runFile(
        caps.tools.cwebp as string,
        ["-quiet", "-q", String(Math.round(options.quality)), "-metadata", "icc", input, "-o", output],
        {
          signal: options.signal,
          timeoutMs: 120_000,
        },
      );
    } else {
      await runFile(caps.tools.dwebp as string, ["-quiet", input, "-o", output], {
        signal: options.signal,
        timeoutMs: 120_000,
      });
    }
  },
};

/** Reads image metadata keys (for tests and diagnostics). */
export async function imagePropertyKeys(path: string): Promise<string[]> {
  const script = `ObjC.import("Foundation"); ObjC.import("ImageIO");
function run(argv) {
  const src = $.CGImageSourceCreateWithURL($.NSURL.fileURLWithPath(argv[0]), $());
  const props = ObjC.castRefToObject($.CGImageSourceCopyPropertiesAtIndex(src, 0, $()));
  return ObjC.deepUnwrap(props.allKeys).join(",");
}`;
  const out = await runFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", script, path], { timeoutMs: 30_000 });
  return out.stdout.trim().split(",").filter(Boolean);
}
