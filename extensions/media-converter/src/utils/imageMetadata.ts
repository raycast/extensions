import fs from "node:fs";
import path from "node:path";
import { getPreferenceValues } from "@raycast/api";
import { runProcess } from "./process";

export function imageMetadataPolicy(
  settings: { stripMetadata?: boolean; removeLocation?: boolean } | undefined,
  prefs: { imageMetadata?: string; defaultStripMetadata?: boolean },
): "preserve" | "location" | "strip" {
  if (settings?.stripMetadata) return "strip";
  if (settings?.removeLocation) return "location";
  if (settings?.stripMetadata === false) return "preserve";
  const mode = prefs.imageMetadata;
  if (mode === "strip" || mode === "location" || mode === "preserve") return mode;
  return prefs.defaultStripMetadata ? "strip" : "preserve";
}

export function findExifTool(): string | undefined {
  const custom = getPreferenceValues<Preferences>().exifToolPath?.trim();
  if (custom) {
    if (!path.isAbsolute(custom) || !fs.existsSync(custom))
      throw new Error("Check the custom ExifTool path in preferences.");
    return custom;
  }
  const binary = process.platform === "win32" ? "exiftool.exe" : "exiftool";
  const dirs = [...(process.env.PATH ?? "").split(path.delimiter), "/opt/homebrew/bin", "/usr/local/bin"];
  return dirs
    .filter((dir) => path.isAbsolute(dir))
    .map((dir) => path.join(dir, binary))
    .find((file) => fs.existsSync(file));
}

// Rebuild from selected fields rather than trying to enumerate every GPS field,
// embedded preview, vendor-specific maker note or XMP location namespace.
const cameraTags = [
  "Make",
  "Model",
  "LensMake",
  "LensModel",
  "FocalLength",
  "FNumber",
  "ExposureTime",
  "ISO",
  "Flash",
  "WhiteBalance",
  "DateTimeOriginal",
  "CreateDate",
  "SubSecTimeOriginal",
  "Artist",
  "Copyright",
  "ImageDescription",
].map((tag) => "-EXIF:" + tag);

export async function applyImageMetadata(
  tool: string,
  source: string,
  output: string,
  policy: "location" | "strip" | "preserve",
  signal?: AbortSignal,
) {
  const args = ["-config", "", "-overwrite_original"];
  if (policy !== "preserve") args.push("-all=", "--ICC_Profile:all");
  // Encoders can drop the profile. Restore it explicitly, independently of EXIF and GPS.
  args.push("-tagsFromFile", path.resolve(source), "-ICC_Profile");
  if (policy !== "strip") {
    if (policy === "location") args.push(...cameraTags);
    else args.push("-EXIF:all", "-XMP:all", "-IPTC:all", "--ThumbnailImage", "--PreviewImage");
    // Pixels have already been normalized by the decoder.
    args.push("--Orientation", "--ExifImageWidth", "--ExifImageHeight");
  }
  const file = path.resolve(output);
  await runProcess({ command: tool, args: [...args, file] }, signal);
  if (policy === "preserve") return;
  const { stdout, stderr } = await runProcess(
    {
      command: tool,
      args: [
        "-config",
        "",
        "-a",
        "-s",
        "-GPS:all",
        "-GPS*",
        "-Location*",
        "-XMP:all",
        "-IPTC:all",
        "-MakerNotes:all",
        file,
      ],
    },
    signal,
  );
  if (stdout.trim() || stderr.trim()) throw new Error("Could not verify location removal. No output was saved.");
}
