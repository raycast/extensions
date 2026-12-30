/**
 * @file operations/optimizeOperation.ts
 *
 * @summary Image optimization operation with support for basic image formats, SVGs, and WebP.
 * @author Stephen Kaplan <skaplanofficial@gmail.com>
 *
 * Created at     : 2023-07-05 23:49:16
 */

import { execFileSync } from "child_process";
import * as fs from "fs";
import path from "path";

import { environment, getPreferenceValues } from "@raycast/api";
import { optimize as svgoOptimize } from "svgo";

import { batchQualities } from "../utilities/optimizationQuality";
import { getAVIFEncPaths, losslessAvifEncArgs } from "../utilities/avif";
import {
  expandTilde,
  getDestinationPaths,
  getScopedTempFile,
  getWebPBinaryPath,
  moveImageResultsToFinalDestination,
} from "../utilities/utils";

const optimizeWEBP = async (webpPath: string, quality?: number) => {
  const optimizedPath = `${path.dirname(webpPath)}/${path.basename(webpPath, path.extname(webpPath))}-optimized.webp`;
  const newPath = (await getDestinationPaths([optimizedPath]))[0];

  const [, cwebpPath] = await getWebPBinaryPath();
  execFileSync(cwebpPath, [
    ...(quality === undefined ? ["-lossless"] : ["-q", String(quality)]),
    webpPath,
    "-o",
    newPath,
  ]);
  return newPath;
};

/**
 * Optimize SVG images using SVGO.
 *
 * @param svgPath The path of the SVG image to optimize.
 * @returns The path of the optimized SVG image.
 */
const optimizeSVG = async (svgPath: string) => {
  const optimizedPath = `${path.dirname(svgPath)}/${path.basename(svgPath, path.extname(svgPath))}-optimized.svg`;
  const newPath = (await getDestinationPaths([optimizedPath]))[0];

  const data = fs.readFileSync(svgPath);
  const result = svgoOptimize(data.toString(), {
    path: newPath,
    multipass: true,
  });
  fs.writeFileSync(newPath, result.data);
  return newPath;
};

const optimizePNG = async (pngPath: string) => {
  const optimizedPath = `${path.dirname(pngPath)}/${path.basename(pngPath, path.extname(pngPath))}-optimized.png`;
  const newPath = (await getDestinationPaths([optimizedPath]))[0];

  const pngoutPath = `${environment.assetsPath}/pngout/pngout`;
  execFileSync("chmod", ["+x", pngoutPath]);
  execFileSync(pngoutPath, ["-s2", "-y", "-force", pngPath, newPath]);
  return newPath;
};

export default async function optimize(sourcePaths: string[], quality?: number) {
  const expandedPaths = sourcePaths.map((file) => expandTilde(file));
  const qualities = batchQualities(expandedPaths, quality, getPreferenceValues<Preferences>().useLosslessConversion);
  const newPaths = await getDestinationPaths(expandedPaths);
  const resultPaths: string[] = [];
  for (const [index, imgPath] of expandedPaths.entries()) {
    const fileQuality = qualities[index];
    const ext = path.extname(imgPath).toLowerCase();
    if (ext === ".webp") {
      resultPaths.push(await optimizeWEBP(imgPath, fileQuality));
    } else if (ext === ".svg") {
      resultPaths.push(await optimizeSVG(imgPath));
    } else if ([".png", ".gif", ".bmp", ".tga"].includes(ext)) {
      resultPaths.push(await optimizePNG(imgPath));
    } else {
      const { dir, name } = path.parse(newPaths[index]);
      const format = ext === ".jpg" ? "jpeg" : ext === ".tif" ? "tiff" : ext.slice(1);
      const newPath = path.join(dir, name + "-optimized." + format);
      if (format === "avif") {
        const { encoderPath, decoderPath } = await getAVIFEncPaths();
        await using png = await getScopedTempFile("tmp", "png");
        execFileSync(decoderPath, [imgPath, png.path]);
        const options = fileQuality === undefined ? losslessAvifEncArgs : ["--qcolor", String(Math.round(fileQuality))];
        execFileSync(encoderPath, [...options, png.path, newPath]);
      } else {
        // Encode directly to avoid a second lossy pass through a temporary JPEG.
        const options = fileQuality === undefined ? "lzw" : String(Math.round(fileQuality));
        execFileSync("sips", ["-s", "format", format, "-s", "formatOptions", options, imgPath, "--out", newPath]);
      }
      resultPaths.push(newPath);
    }
  }
  await moveImageResultsToFinalDestination(resultPaths);
  return resultPaths;
}
