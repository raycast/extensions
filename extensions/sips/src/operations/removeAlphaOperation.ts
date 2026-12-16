/**
 * @file operations/removeAlphaOperation.ts
 *
 * @summary Removes the alpha channel from images by flattening against a background color and saving as RGB PNG.
 */

import { execFileSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import path from "path";

import { runAppleScript } from "@raycast/utils";

import { getAVIFEncPaths } from "../utilities/avif";
import { Color, Colors } from "../utilities/types";
import {
  convertSVG,
  expandTilde,
  getDestinationPaths,
  getScopedTempFile,
  getWebPBinaryPath,
  hexToRGBA,
  moveImageResultsToFinalDestination,
} from "../utilities/utils";

const REMOVE_ALPHA_JXA_SCRIPT = `
ObjC.import("CoreGraphics");
ObjC.import("CoreImage");
ObjC.import("ImageIO");
ObjC.import("Foundation");

function run(argv) {
  const sourcePath = argv[0];
  const outputPath = argv[1];
  const r = parseFloat(argv[2]) / 255.0;
  const g = parseFloat(argv[3]) / 255.0;
  const b = parseFloat(argv[4]) / 255.0;

  const sourceURL = $.NSURL.fileURLWithPath(sourcePath);
  const imageSource = $.CGImageSourceCreateWithURL(sourceURL, null);
  if (!imageSource) {
    throw new Error("Failed to open image: " + sourcePath);
  }

  let srcImg = $.CGImageSourceCreateImageAtIndex(imageSource, 0, null);
  if (!srcImg) {
    throw new Error("Failed to decode image: " + sourcePath);
  }

  const cfProps = $.CGImageSourceCopyPropertiesAtIndex(imageSource, 0, null);
  const propsObj = cfProps ? ObjC.deepUnwrap(ObjC.castRefToObject(cfProps)) : {};

  const orientation = typeof propsObj.Orientation === "number" ? propsObj.Orientation : 1;
  if (orientation > 1 && orientation <= 8) {
    const ciImage = $.CIImage.imageWithCGImage(srcImg).imageByApplyingOrientation(orientation);
    const ciContext = $.CIContext.alloc.init;
    const orientedImg = ciContext.createCGImageFromRect(ciImage, ciImage.extent);
    if (orientedImg) {
      srcImg = orientedImg;
    }
  }

  const width = $.CGImageGetWidth(srcImg);
  const height = $.CGImageGetHeight(srcImg);
  if (!width || !height) {
    throw new Error("Image has invalid dimensions: " + sourcePath);
  }

  const srcCS = $.CGImageGetColorSpace(srcImg);
  const model = srcCS ? Number($.CGColorSpaceGetModel(srcCS)) : -1;
  const targetCS =
    srcCS && model === Number($.kCGColorSpaceModelRGB)
      ? srcCS
      : $.CGColorSpaceCreateWithName($.kCGColorSpaceSRGB);

  const ctx = $.CGBitmapContextCreate(
    null,
    width,
    height,
    8,
    width * 4,
    targetCS,
    $.kCGImageAlphaNoneSkipLast,
  );
  if (!ctx) {
    throw new Error("Failed to create RGB bitmap context for: " + sourcePath);
  }

  const bgColor = $.CGColorCreateSRGB(r, g, b, 1.0);
  $.CGContextSetFillColorWithColor(ctx, bgColor);
  $.CGContextFillRect(ctx, $.CGRectMake(0, 0, width, height));
  $.CGContextDrawImage(ctx, $.CGRectMake(0, 0, width, height), srcImg);

  const outImg = $.CGBitmapContextCreateImage(ctx);
  if (!outImg) {
    throw new Error("Failed to create output image for: " + sourcePath);
  }

  const outProps = {};
  if (typeof propsObj.DPIWidth === "number") outProps.DPIWidth = propsObj.DPIWidth;
  if (typeof propsObj.DPIHeight === "number") outProps.DPIHeight = propsObj.DPIHeight;

  const outURL = $.NSURL.fileURLWithPath(outputPath);
  const dest = $.CGImageDestinationCreateWithURL(outURL, $("public.png"), 1, null);
  if (!dest) {
    throw new Error("Failed to create PNG destination: " + outputPath);
  }

  $.CGImageDestinationAddImage(dest, outImg, Object.keys(outProps).length ? $(outProps) : null);
  if (!$.CGImageDestinationFinalize(dest)) {
    throw new Error("Failed to write PNG without alpha channel: " + outputPath);
  }

  return outputPath;
}
`;

/**
 * Parses a hex color (#RGB, RGB, #RRGGBB, RRGGBB) or named HTML color into an opaque Color object.
 * Defaults to solid white (#FFFFFF) when no color string is provided.
 */
export function parseOpaqueColor(colorString?: string): Color {
  const trimmed = colorString?.trim();
  if (!trimmed) {
    return { red: 255, green: 255, blue: 255, alpha: 255 };
  }

  const shortHexMatch = trimmed.match(/^#?([0-9A-Fa-f]{3})$/);
  if (shortHexMatch) {
    const [r, g, b] = shortHexMatch[1].split("");
    return hexToRGBA(`#${r}${r}${g}${g}${b}${b}`);
  }

  if (trimmed.match(/^#?[0-9A-Fa-f]{6}$/)) {
    return hexToRGBA(trimmed);
  }

  const normalizedName = trimmed.toLowerCase().replaceAll(" ", "");
  if (Object.prototype.hasOwnProperty.call(Colors, normalizedName)) {
    return hexToRGBA(Colors[normalizedName as keyof typeof Colors]);
  }

  throw new Error(
    `'${colorString}' is not a valid color string. Please provide a valid hex color (e.g. #FFFFFF or #FFF) or named HTML color (e.g. white).`,
  );
}

/**
 * Resolves a safe output path that only overwrites the current source file itself,
 * never colliding with other existing files, earlier outputs, or remaining batch inputs.
 */
export function resolveSafeDestinationPath(
  candidatePath: string,
  currentSourcePath: string,
  earlierOutputs: string[],
  remainingSources: string[],
  fileExists: (targetPath: string) => boolean = fs.existsSync,
): string {
  const protectedSources = new Set(remainingSources);
  const isConflict = (targetPath: string) => {
    if (earlierOutputs.includes(targetPath) || protectedSources.has(targetPath)) {
      return true;
    }
    if (targetPath === currentSourcePath) {
      return false;
    }
    return os.tmpdir() !== path.dirname(targetPath) && fileExists(targetPath);
  };

  if (!isConflict(candidatePath)) {
    return candidatePath;
  }

  const dir = path.dirname(candidatePath);
  const fileExt = path.extname(candidatePath);
  const base = path.basename(candidatePath, fileExt);
  let iter = 2;
  let uniquePath = path.join(dir, `${base}-${iter}${fileExt}`);
  while (isConflict(uniquePath)) {
    iter++;
    uniquePath = path.join(dir, `${base}-${iter}${fileExt}`);
  }
  return uniquePath;
}

/**
 * Runs the CoreGraphics/ImageIO JXA script via Raycast's runAppleScript helper to strip the alpha channel
 * from an image file and write an RGB PNG.
 */
async function flattenAlphaToPng(sourcePath: string, outputPath: string, bgColor: Color): Promise<void> {
  await runAppleScript(
    REMOVE_ALPHA_JXA_SCRIPT,
    [sourcePath, outputPath, String(bgColor.red), String(bgColor.green), String(bgColor.blue)],
    { language: "JavaScript", timeout: 60 * 1000 * 5 },
  );
}

/**
 * Removes the alpha channel from the given images, flattening transparent areas against the specified
 * background color (white by default) and saving each result as an RGB PNG without an alpha channel.
 *
 * @param sourcePaths The paths of the images to process.
 * @param bgColorString Optional background color string (hex or HTML color name). Defaults to white (#FFFFFF).
 * @returns A promise that resolves to the paths of the resulting RGB PNG images.
 */
export default async function removeAlpha(sourcePaths: string[], bgColorString?: string): Promise<string[]> {
  const bgColor = parseOpaqueColor(bgColorString);
  const expandedPaths = sourcePaths.map((p) => expandTilde(p));
  const resultPaths: string[] = [];
  const runId = Date.now();

  for (const [index, imagePath] of expandedPaths.entries()) {
    const ext = path.extname(imagePath).toLowerCase();
    if (ext === ".pdf") {
      throw new Error("PDF files are not supported by Remove Alpha Channel.");
    }

    const isPng = ext === ".png";
    const candidatePath = (await getDestinationPaths([imagePath], false, isPng ? undefined : "png"))[0];
    const newPath = resolveSafeDestinationPath(candidatePath, imagePath, resultPaths, expandedPaths.slice(index + 1));

    let inputPath = imagePath;
    await using tempDecodedPng = await getScopedTempFile(`sips-remove-alpha-src-${runId}-${index}`, "png");
    await using tempOutputPng = await getScopedTempFile(`sips-remove-alpha-out-${runId}-${index}`, "png");

    if (ext === ".webp") {
      const [dwebpPath] = await getWebPBinaryPath();
      execFileSync(dwebpPath, [imagePath, "-o", tempDecodedPng.path]);
      inputPath = tempDecodedPng.path;
    } else if (ext === ".avif") {
      const { decoderPath } = await getAVIFEncPaths();
      execFileSync(decoderPath, [imagePath, tempDecodedPng.path]);
      inputPath = tempDecodedPng.path;
    } else if (ext === ".svg") {
      await convertSVG("PNG", imagePath, tempDecodedPng.path);
      inputPath = tempDecodedPng.path;
    }

    await flattenAlphaToPng(inputPath, tempOutputPng.path, bgColor);
    await fs.promises.mkdir(path.dirname(newPath), { recursive: true });
    await fs.promises.copyFile(tempOutputPng.path, newPath);
    resultPaths.push(newPath);
  }

  await moveImageResultsToFinalDestination(resultPaths);
  return resultPaths;
}
