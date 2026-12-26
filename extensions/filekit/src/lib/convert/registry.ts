import { rm } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { FileKitError } from "../errors";
import type { ConflictHandlers, CreateResult } from "../filesystem/create";
import { extensionOf, splitName } from "../filesystem/names";
import { publishTemp, tempPathIn } from "../filesystem/transfer";
import { dataConverter } from "./data";
import { markdownConverter, textutilConverter } from "./document";
import { documentPdfConverter } from "./pdf-document";
import { imageIOConverter, sipsConverter, webpConverter } from "./image";
import { afconvertConverter, avconvertConverter, ffmpegConverter } from "./media";
import { type Capabilities, type Conversion, type ConversionOptions, type Converter, GROUP_ORDER } from "./types";

/** Earlier converters win when two offer the same conversion id for an input (built-in tools first). */
export const CONVERTERS: readonly Converter[] = [
  sipsConverter,
  webpConverter,
  imageIOConverter,
  markdownConverter,
  textutilConverter,
  documentPdfConverter,
  dataConverter,
  avconvertConverter,
  afconvertConverter,
  ffmpegConverter,
];

export interface Resolved {
  conversion: Conversion;
  converter: Converter;
}

/** Every conversion available for one extension, deduplicated by id. */
export function conversionsFor(
  ext: string,
  caps: Capabilities,
  converters: readonly Converter[] = CONVERTERS,
): Map<string, Resolved> {
  const result = new Map<string, Resolved>();
  for (const converter of converters) {
    if (!converter.isAvailable(caps)) {
      continue;
    }
    for (const conversion of converter.conversions(ext, caps)) {
      if (!result.has(conversion.id)) {
        result.set(conversion.id, { conversion, converter });
      }
    }
  }
  return result;
}

/** Conversions that apply to every selected file, in group order. */
export function commonConversions(
  paths: string[],
  caps: Capabilities,
  converters: readonly Converter[] = CONVERTERS,
): Conversion[] {
  const exts = [...new Set(paths.map((p) => extensionOf(basename(p))))];
  if (exts.length === 0 || exts.includes("")) {
    return [];
  }
  const perExt = exts.map((e) => conversionsFor(e, caps, converters));
  const [first, ...rest] = perExt;
  const common = [...first.values()].filter((r) => rest.every((m) => m.has(r.conversion.id))).map((r) => r.conversion);
  return common.sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
}

export function outputNameFor(
  input: string,
  conversion: Conversion,
  options: Pick<ConversionOptions, "maxDimension">,
): string {
  const { base, ext } = splitName(basename(input));
  const outExt = conversion.outputExtension === "same" ? ext.slice(1) : conversion.outputExtension;
  const suffix =
    conversion.id === "image:resize" ? ` (${Math.round(options.maxDimension ?? 0)}px)` : (conversion.nameSuffix ?? "");
  return `${base}${suffix}${outExt ? `.${outExt}` : ""}`;
}

/**
 * Converts one file next to itself. The tool writes a hidden temp file with the right extension,
 * which is then published under a free name. The source is never touched.
 */
export async function convertFile(
  input: string,
  conversionId: string,
  options: ConversionOptions,
  caps: Capabilities,
  handlers: ConflictHandlers,
  converters: readonly Converter[] = CONVERTERS,
): Promise<CreateResult> {
  const ext = extensionOf(basename(input));
  const resolved = conversionsFor(ext, caps, converters).get(conversionId);
  if (!resolved) {
    throw new FileKitError("not-supported", `${basename(input)} can't be converted that way`);
  }
  const name = outputNameFor(input, resolved.conversion, options);
  const outExt = extensionOf(name);
  const temp = tempPathIn(dirname(input), outExt ? `.${outExt}` : "");
  try {
    await resolved.converter.convert(input, temp, resolved.conversion, options, caps);
  } catch (error) {
    await rm(temp, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
  return publishTemp(temp, dirname(input), name, handlers);
}
