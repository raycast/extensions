import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { chmod, copyFile, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, parse } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const generator =
  /^(?:OpenAI|ChatGPT|DALL[· -]?E|Stable Diffusion|AUTOMATIC1111|ComfyUI|InvokeAI|Midjourney|NovelAI|Adobe Firefly)\b/i;
const aiSource = /(?:^|\/)(?:trainedAlgorithmicMedia|compositeSynthetic|compositeWithTrainedAlgorithmicMedia)$/i;
const generationSettings = /\bSteps:\s*\d+\s*,\s*Sampler:[^\n]+?\bSeed:\s*\d+/i;
const supportedTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
const readTags = [
  "MIMEType",
  "Error",
  "PNG:Generation*",
  "XMP-iptcExt:AI*",
  "*DigitalSourceType",
  "Software",
  "CreatorTool",
  "UserComment",
  "Comment",
  "Make",
  "Model",
  "PNG:Description",
  "PNG:Source",
  "JUMBF:JUMDType",
  "XMP-dcterms:Provenance",
];

async function exiftool(assets: string, args: string[]) {
  try {
    const result = await execFileAsync(
      "/usr/bin/perl",
      [join(assets, "exiftool", "exiftool"), "-config", join(assets, "generation.config"), ...args],
      { maxBuffer: 32 * 1024 * 1024 },
    );
    return result.stdout;
  } catch (error) {
    const detail = (error as { stderr?: string }).stderr?.trim().split("\n")[0];
    throw new Error(detail || "ExifTool could not process the image.");
  }
}

async function inspect(assets: string, file: string) {
  // Family 4 keeps duplicate C2PA assertions visible when a file has several manifests.
  const json = await exiftool(assets, ["-j", "-G1:4", "-a", "-n", ...readTags.map((tag) => `-${tag}`), file]);
  const [metadata] = JSON.parse(json) as Record<string, unknown>[];
  if (metadata["ExifTool:Error"]) throw new Error(String(metadata["ExifTool:Error"]));
  if (!supportedTypes.has(String(metadata["File:MIMEType"]))) throw new Error("Unsupported image format.");

  const tags = new Set<string>();
  const novelAI = /^NovelAI\b/i.test(String(metadata["PNG:Software"]));
  let aiManifest = false;
  for (const [key, raw] of Object.entries(metadata)) {
    const [group, ...parts] = key.split(":");
    const name = parts.at(-1) ?? "";
    const value = String(raw);
    if (name.endsWith("DigitalSourceType") && aiSource.test(value)) {
      if (group === "CBOR" || group === "JSON") aiManifest = true;
      if (group === "XMP-iptcExt") tags.add(`${group}:${name}`);
    }
    const tag = `${group}:${name}`;
    if (tag.startsWith("PNG:Generation") || /^XMP-iptcExt:AI(?:System|Prompt)/.test(tag)) tags.add(tag);
    if (/^(Software|CreatorTool)$/.test(name) && generator.test(value)) tags.add(tag);
    if (/^(UserComment|Comment)$/.test(name) && generationSettings.test(value)) tags.add(tag);
    if (/^(Make|Model)$/.test(name) && /^(?:prompt|workflow):\s*\{/i.test(value)) tags.add(tag);
    if (novelAI && /^PNG:(Description|Source|Comment)$/.test(tag)) tags.add(tag);
  }
  if (aiManifest && metadata["JUMBF:JUMDType"]) {
    tags.add("JUMBF:all");
    if (/^(?:self#jumbf=|urn:c2pa:)/i.test(String(metadata["XMP-dcterms:Provenance"]))) {
      tags.add("XMP-dcterms:Provenance");
    }
  }
  return tags;
}

// Exclusive creation also protects copies produced by simultaneous commands.
async function saveCopy(cleaned: string, original: string) {
  const { dir, name, ext } = parse(original);
  for (let index = 1; ; index++) {
    const suffix = index === 1 ? "" : ` ${index}`;
    const destination = join(dir, `${name}-clean${suffix}${ext}`);
    try {
      await copyFile(cleaned, destination, constants.COPYFILE_EXCL);
      return destination;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

export async function cleanImage(assets: string, file: string) {
  if (!/\.(?:png|jpe?g|webp)$/i.test(file)) return { status: "unsupported" } as const;
  const info = await stat(file);
  if (!info.isFile()) return { status: "unsupported" } as const;
  const tags = await inspect(assets, file);
  if (!tags.size) return { status: "unchanged" } as const;

  const temporary = await mkdtemp(join(tmpdir(), "raycast-metadata-"));
  try {
    const cleaned = join(temporary, basename(file));
    await exiftool(assets, [...Array.from(tags, (tag) => `-${tag}=`), "-o", cleaned, file]);
    if ((await inspect(assets, cleaned)).size) throw new Error("Some recognized AI metadata could not be removed.");
    await chmod(cleaned, info.mode & 0o777);
    return { status: "saved", path: await saveCopy(cleaned, file) } as const;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
