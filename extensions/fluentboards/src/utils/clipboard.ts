import { execFile } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { tr } from "./i18n";

const IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".bmp",
  ".tiff",
  ".tif",
  ".webp",
  ".avif",
  ".ico",
  ".heic",
]);

function execFileAsync(cmd: string, args: string[], timeout = 10000) {
  return new Promise<string>((resolve, reject) => {
    execFile(cmd, args, { timeout }, (err, stdout) => {
      if (err) return reject(err);
      resolve(String(stdout ?? ""));
    });
  });
}

export interface ClipboardImageFile {
  filePath: string;
  isTemp: boolean;
}

/**
 * Reads an image from the macOS clipboard:
 * 1. PNG data (screenshots / copied images)
 * 2. TIFF data (converted to PNG via sips)
 * 3. Copied image file from Finder (furl)
 */
export async function getClipboardImageFile(): Promise<ClipboardImageFile> {
  const ts = Date.now();
  const pngPath = path.join(os.tmpdir(), `fb-clipboard-${ts}.png`);
  const tiffPath = path.join(os.tmpdir(), `fb-clipboard-${ts}.tiff`);

  // 1. Check for a copied image file in Finder first (preserves original filename/format)
  const fileScript = `
try
  set f to the clipboard as «class furl»
  return POSIX path of f
on error
  return ""
end try
`;
  const copiedPath = (
    await execFileAsync("/usr/bin/osascript", ["-e", fileScript])
  ).trim();
  if (
    copiedPath &&
    IMAGE_EXTENSIONS.has(path.extname(copiedPath).toLowerCase()) &&
    fs.existsSync(copiedPath) &&
    fs.statSync(copiedPath).isFile()
  ) {
    return { filePath: copiedPath, isTemp: false };
  }

  // 2. Check PNG clipboard data
  const pngScript = `
set outFile to POSIX file "${pngPath}"
try
  set imgData to the clipboard as «class PNGf»
  set f to open for access outFile with write permission
  write imgData to f
  close access f
  return "png"
on error
  return "none"
end try
`;
  const r1 = (
    await execFileAsync("/usr/bin/osascript", ["-e", pngScript])
  ).trim();
  if (r1 === "png" && fs.existsSync(pngPath) && fs.statSync(pngPath).size > 0) {
    return { filePath: pngPath, isTemp: true };
  }

  // 3. Check TIFF clipboard data and convert to PNG
  const tiffScript = `
set outFile to POSIX file "${tiffPath}"
try
  set imgData to the clipboard as TIFF picture
  set f to open for access outFile with write permission
  write imgData to f
  close access f
  return "tiff"
on error
  return "none"
end try
`;
  const r2 = (
    await execFileAsync("/usr/bin/osascript", ["-e", tiffScript])
  ).trim();
  if (
    r2 === "tiff" &&
    fs.existsSync(tiffPath) &&
    fs.statSync(tiffPath).size > 0
  ) {
    await execFileAsync("/usr/bin/sips", [
      "-s",
      "format",
      "png",
      tiffPath,
      "--out",
      pngPath,
    ]);
    try {
      fs.unlinkSync(tiffPath);
    } catch {
      // ignore
    }
    return { filePath: pngPath, isTemp: true };
  }

  throw new Error(
    tr(
      "No image found in clipboard (supports screenshots, copied PNG/TIFF images, or copied image files from Finder)",
      "剪贴板中没有图片（支持截图、复制的 PNG/TIFF 图片或在访达中复制的图片文件）",
    ),
  );
}

export function cleanupTempFile(file: ClipboardImageFile | null) {
  if (file?.isTemp) {
    try {
      fs.unlinkSync(file.filePath);
    } catch {
      // ignore
    }
  }
}
