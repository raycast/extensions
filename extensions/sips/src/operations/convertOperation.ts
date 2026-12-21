/**
 * @file operations/convertOperation.ts
 *
 * @summary Image conversion operation with support for basic image formats, SVGs, WebP, and PDFs.
 * @author Stephen Kaplan <skaplanofficial@gmail.com>
 *
 * Created at     : 2023-07-dd 00:19:37
 */

import { execFileSync } from "child_process";
import { existsSync, readdirSync } from "fs";
import os from "os";
import path from "path";

import { environment, getPreferenceValues } from "@raycast/api";

import { getAVIFEncPaths, losslessAvifEncArgs } from "../utilities/avif";
import { getJXLEncPaths, losslessJxlEncArgs } from "../utilities/jxl";
import {
  addItemToRemove,
  convertPDF,
  convertSVG,
  expandTilde,
  getDestinationPaths,
  getScopedTempFile,
  getWebPBinaryPath,
  moveImageResultsToFinalDestination,
} from "../utilities/utils";

function cwebpCommandArgs(inputPath: string, outputPath: string, lossless: boolean): string[] {
  return [...(lossless ? ["-lossless"] : []), inputPath, "-o", outputPath];
}

function potraceBinaryPath(): string {
  return path.join(environment.assetsPath, "potrace/potrace");
}

/**
 * All supported image formats for conversion.
 */
export const imageFormats = [
  "ASTC",
  "AVIF",
  "BMP",
  "DDS",
  "EXR",
  "GIF",
  "HEIC",
  "HEICS",
  "ICNS",
  "ICO",
  "JPEG",
  "JP2",
  "JXL",
  "KTX",
  "PBM",
  "PDF",
  "PNG",
  "PSD",
  "PVR",
  "TGA",
  "TIFF",
  "WEBP",
  "SVG",
] as const;

/**
 * Converts images to the specified format, storing the results according to the user's preferences.
 *
 * @param sourcePaths The paths of the images to convert.
 * @param desiredType The desired format to convert the images to.
 * @returns A promise that resolves when the operation is complete.
 */
export default async function convert(
  sourcePaths: string[],
  desiredType: string,
  outputPaths?: string[],
  intermediate = false,
) {
  const preferences = getPreferenceValues<Preferences.Convert>();
  if (environment.commandName === "tools/convert-images") {
    preferences.jpegExtension = "jpg";
  }

  const resultPaths = [];
  const expandedPaths = sourcePaths.map((path) => expandTilde(path));

  for (const [index, item] of expandedPaths.entries()) {
    const originalType = path.extname(item).slice(1);
    const newType = desiredType === "JPEG" ? preferences.jpegExtension : desiredType.toLowerCase();
    const newPath = outputPaths?.[index] || (await getDestinationPaths([item], false, newType))[0];

    if (desiredType === "WEBP" && originalType.toLowerCase() !== "svg") {
      // Input Format -> WebP
      const [, cwebpPath] = await getWebPBinaryPath();
      if (originalType.toLowerCase() == "avif") {
        // AVIF -> PNG -> WebP
        const { decoderPath } = await getAVIFEncPaths();
        await using pngFile = await getScopedTempFile("tmp", "png");
        execFileSync(decoderPath, [item, pngFile.path]);
        execFileSync(cwebpPath, cwebpCommandArgs(pngFile.path, newPath, preferences.useLosslessConversion));
      } else if (originalType.toLowerCase() == "jxl") {
        // JXL -> PNG -> WebP
        const { decoderPath } = await getJXLEncPaths();
        await using pngFile = await getScopedTempFile("tmp", "png");
        execFileSync(decoderPath, [item, pngFile.path]);
        execFileSync(cwebpPath, cwebpCommandArgs(pngFile.path, newPath, preferences.useLosslessConversion));
      } else if (originalType.toLowerCase() == "pdf") {
        // PDF -> PNG -> WebP
        const folderPath = path.join(
          newPath.split("/").slice(0, -1).join("/"),
          path.basename(newPath, ".webp") + " WebP",
        );
        execFileSync("mkdir", ["-p", folderPath]);
        await convertPDF("PNG", item, folderPath, true);

        const pngFiles = readdirSync(folderPath)
          .filter((file) => file.endsWith(".png"))
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
          .map((file) => path.join(folderPath, file));
        for (const pngFile of pngFiles) {
          const webpPath = pngFile.replace(/\.png$/, ".webp");
          execFileSync(cwebpPath, cwebpCommandArgs(pngFile, webpPath, preferences.useLosslessConversion));
          await addItemToRemove(pngFile);
          resultPaths.push(webpPath);
        }
        if (os.tmpdir() === path.dirname(newPath)) {
          await addItemToRemove(folderPath);
        }
        continue;
      } else {
        execFileSync(cwebpPath, cwebpCommandArgs(item, newPath, preferences.useLosslessConversion));
      }
    } else if (originalType.toLowerCase() == "svg") {
      if (["AVIF", "JXL", "PDF", "WEBP"].includes(desiredType)) {
        // SVG -> PNG -> AVIF, JXL, PDF, or WebP
        await using pngFile = await getScopedTempFile("tmp", "png");
        await convertSVG("PNG", item, pngFile.path);
        await convert([pngFile.path], desiredType, [newPath], true);
      } else {
        // SVG -> NSBitmapImageRep -> Desired Format
        await convertSVG(desiredType, item, newPath);
        await convert([newPath], desiredType, [newPath], true);
      }
    } else if (desiredType == "SVG") {
      await using bmpFile = await getScopedTempFile("tmp", "bmp");
      execFileSync("chmod", ["+x", potraceBinaryPath()]);
      if (originalType.toLowerCase() == "webp") {
        // WebP -> PNG -> BMP -> SVG
        await using pngFile = await getScopedTempFile("tmp", "png");
        const [dwebpPath] = await getWebPBinaryPath();
        execFileSync(dwebpPath, [item, "-o", pngFile.path]);
        execFileSync("sips", ["--setProperty", "format", "bmp", pngFile.path, "--out", bmpFile.path]);
        execFileSync(potraceBinaryPath(), ["-s", "--tight", "-o", newPath, bmpFile.path]);
      } else if (originalType.toLowerCase() == "jxl") {
        // JXL -> PNG -> BMP -> SVG
        await using pngFile = await getScopedTempFile("tmp", "png");
        const { decoderPath } = await getJXLEncPaths();
        execFileSync(decoderPath, [item, pngFile.path]);
        execFileSync("sips", ["--setProperty", "format", "bmp", pngFile.path, "--out", bmpFile.path]);
        execFileSync(potraceBinaryPath(), ["-s", "--tight", "-o", newPath, bmpFile.path]);
      } else if (originalType.toLowerCase() == "pdf") {
        // PDF -> PNG -> BMP -> SVG
        const folderPath = path.join(
          newPath.split("/").slice(0, -1).join("/"),
          path.basename(newPath, ".svg") + " SVG",
        );
        execFileSync("mkdir", ["-p", folderPath]);
        await convertPDF("PNG", item, folderPath, true);

        const pngFiles = readdirSync(folderPath)
          .filter((file) => file.endsWith(".png"))
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
          .map((file) => path.join(folderPath, file));
        for (const pngFile of pngFiles) {
          const svgPath = pngFile.replace(/\.png$/, ".svg");
          execFileSync("sips", ["--setProperty", "format", "bmp", pngFile, "--out", bmpFile.path]);
          execFileSync(potraceBinaryPath(), ["-s", "--tight", "-o", svgPath, bmpFile.path]);
          await addItemToRemove(pngFile);
          resultPaths.push(svgPath);
        }
        if (os.tmpdir() === path.dirname(newPath)) {
          await addItemToRemove(folderPath);
        }
        continue;
      } else {
        // Input Format -> BMP -> SVG
        execFileSync("sips", ["--setProperty", "format", "bmp", item, "--out", bmpFile.path]);
        execFileSync(potraceBinaryPath(), ["-s", "--tight", "-o", newPath, bmpFile.path]);
      }
    } else if (desiredType == "AVIF") {
      // Input Format -> PNG -> AVIF
      const { encoderPath } = await getAVIFEncPaths();
      if (originalType.toLowerCase() == "pdf") {
        // PDF -> PNG -> AVIF
        const folderPath = path.join(
          newPath.split("/").slice(0, -1).join("/"),
          path.basename(newPath, ".avif") + " AVIF",
        );
        execFileSync("mkdir", ["-p", folderPath]);
        await convertPDF("PNG", item, folderPath, true);

        const pngFiles = readdirSync(folderPath)
          .filter((file) => file.endsWith(".png"))
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
          .map((file) => path.join(folderPath, file));
        for (const pngFile of pngFiles) {
          const avifPath = pngFile.replace(/\.png$/, ".avif");
          execFileSync(encoderPath, [
            ...(preferences.useLosslessConversion ? losslessAvifEncArgs : []),
            pngFile,
            avifPath,
          ]);
          await addItemToRemove(pngFile);
          resultPaths.push(avifPath);
        }
        if (os.tmpdir() === path.dirname(newPath)) {
          await addItemToRemove(folderPath);
        }
        continue;
      } else {
        await using pngFile = await getScopedTempFile("tmp", "png");
        await convert([item], "PNG", [pngFile.path], true);
        execFileSync(encoderPath, [
          ...(preferences.useLosslessConversion ? losslessAvifEncArgs : []),
          pngFile.path,
          newPath,
        ]);
      }
    } else if (desiredType == "JXL") {
      // Input Format -> PNG -> JXL
      const { encoderPath } = await getJXLEncPaths();
      if (originalType.toLowerCase() == "pdf") {
        // PDF -> PNG -> JXL
        // A new folder for every run, so converting the same PDF again keeps the earlier export.
        const baseFolderPath = path.join(
          newPath.split("/").slice(0, -1).join("/"),
          path.basename(newPath, ".jxl") + " JXL",
        );
        let folderPath = baseFolderPath;
        for (let copy = 2; existsSync(folderPath); copy++) {
          folderPath = `${baseFolderPath} ${copy}`;
        }
        execFileSync("mkdir", ["-p", folderPath]);
        await convertPDF("PNG", item, folderPath, true);

        const pngFiles = readdirSync(folderPath)
          .filter((file) => file.endsWith(".png"))
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
          .map((file) => path.join(folderPath, file));
        for (const pngFile of pngFiles) {
          const jxlPath = pngFile.replace(/\.png$/, ".jxl");
          execFileSync(encoderPath, [
            ...(preferences.useLosslessConversion ? losslessJxlEncArgs : []),
            pngFile,
            jxlPath,
          ]);
          await addItemToRemove(pngFile);
          resultPaths.push(jxlPath);
        }
        if (os.tmpdir() === path.dirname(newPath)) {
          await addItemToRemove(folderPath);
        }
        continue;
      } else {
        await using pngFile = await getScopedTempFile("tmp", "png");
        await convert([item], "PNG", [pngFile.path], true);
        execFileSync(encoderPath, [
          ...(preferences.useLosslessConversion ? losslessJxlEncArgs : []),
          pngFile.path,
          newPath,
        ]);
      }
    } else if (originalType.toLowerCase() == "webp") {
      // WebP -> PNG -> Desired Format
      const [dwebpPath] = await getWebPBinaryPath();
      execFileSync(dwebpPath, [item, "-o", newPath]);
      execFileSync("sips", ["--setProperty", "format", desiredType.toLowerCase(), newPath]);
    } else if (originalType.toLowerCase() == "pdf") {
      // PDF -> Desired Format
      const itemName = path.basename(item);
      const folderName = `${itemName?.substring(0, itemName.lastIndexOf("."))} ${desiredType}`;
      const folderPath = path.join(newPath.split("/").slice(0, -1).join("/"), folderName);
      execFileSync("mkdir", ["-p", folderPath]);
      await convertPDF(desiredType, item, folderPath);
    } else if (originalType.toLowerCase() == "avif") {
      // AVIF -> PNG -> Desired Format
      const { decoderPath } = await getAVIFEncPaths();
      await using pngFile = await getScopedTempFile("tmp", "png");
      execFileSync(decoderPath, [item, pngFile.path]);
      await convert([pngFile.path], desiredType, [newPath], true);
    } else if (originalType.toLowerCase() == "jxl") {
      // JXL -> PNG -> Desired Format
      const { decoderPath } = await getJXLEncPaths();
      await using pngFile = await getScopedTempFile("tmp", "png");
      execFileSync(decoderPath, [item, pngFile.path]);
      await convert([pngFile.path], desiredType, [newPath], true);
    } else {
      // General Input Format -> Desired Format
      execFileSync("sips", ["--setProperty", "format", desiredType.toLowerCase(), item, "--out", newPath]);
    }

    resultPaths.push(newPath);
  }

  if (!intermediate) {
    await moveImageResultsToFinalDestination(resultPaths);
  }
  return resultPaths;
}
