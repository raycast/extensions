import { randomUUID } from "node:crypto";
import { FileKitError } from "../errors";
import type { CreateResult } from "../filesystem/create";
import {
  createVersionedStore,
  hasDangerousKey,
  isRecord,
  type KeyValueStore,
  type VersionedSpec,
} from "../storage/versioned";
import {
  addBorder,
  audioBitrate,
  compressVideo,
  cropToRatio,
  extractFrames,
  flipImage,
  isAudio,
  isEditableImage,
  isVideo,
  type MediaContext,
  mediaInfo,
  removeLocation,
  rotateImage,
  thumbnail,
  VIDEO_PRESETS,
  watermarkImage,
  type WatermarkPosition,
} from "./kit";
import { evenFrameTimes } from "./math";

/** Operations a preset can repeat. Each takes a few simple parameters. */
export const MEDIA_OPS = {
  "image-rotate": { label: "Rotate", kind: "image" },
  "image-flip": { label: "Flip", kind: "image" },
  "image-ratio": { label: "Crop to Ratio", kind: "image" },
  "image-border": { label: "Add Border", kind: "image" },
  "image-thumbnail": { label: "Thumbnail", kind: "image" },
  "image-watermark": { label: "Watermark", kind: "image" },
  "image-no-location": { label: "Remove Location", kind: "image" },
  "video-compress": { label: "Compress Video", kind: "video" },
  "video-frames": { label: "Extract Frames", kind: "video" },
  "audio-bitrate": { label: "Audio Bit Rate", kind: "audio" },
} as const;

export type MediaOpId = keyof typeof MEDIA_OPS;
export type MediaParams = Record<string, string | number | boolean>;

export interface MediaPreset {
  id: string;
  name: string;
  op: MediaOpId;
  params: MediaParams;
}

export function appliesTo(op: MediaOpId, path: string): boolean {
  const kind = MEDIA_OPS[op].kind;
  return kind === "image" ? isEditableImage(path) : kind === "video" ? isVideo(path) : isAudio(path) || isVideo(path);
}

const num = (p: MediaParams, k: string, d: number) => (typeof p[k] === "number" ? (p[k] as number) : d);
const str = (p: MediaParams, k: string, d: string) => (typeof p[k] === "string" ? (p[k] as string) : d);

/** Runs one operation on one file, with the parameters a form or preset gives. */
export async function runMediaOp(
  op: MediaOpId,
  params: MediaParams,
  path: string,
  ctx: MediaContext,
  quality = 85,
): Promise<CreateResult> {
  switch (op) {
    case "image-rotate": {
      const d = num(params, "degrees", 90);
      if (d !== 90 && d !== 180 && d !== 270) throw new FileKitError("not-supported", "Rotate by 90, 180 or 270");
      return rotateImage(path, d, ctx);
    }
    case "image-flip":
      return flipImage(path, str(params, "direction", "horizontal") === "vertical" ? "vertical" : "horizontal", ctx);
    case "image-ratio":
      return cropToRatio(path, num(params, "rw", 1), num(params, "rh", 1), ctx);
    case "image-border":
      return addBorder(path, num(params, "px", 20), str(params, "color", "#FFFFFF"), ctx);
    case "image-thumbnail":
      return thumbnail(path, num(params, "size", 512), ctx, str(params, "format", "jpeg") === "png" ? "png" : "jpeg");
    case "image-watermark":
      return watermarkImage(
        path,
        {
          text: str(params, "text", ""),
          position: str(params, "position", "bottom-right") as WatermarkPosition,
          opacity: num(params, "opacity", 0.6),
          size: num(params, "size", 0.05),
          color: str(params, "color", "#FFFFFF"),
        },
        quality,
        ctx,
      );
    case "image-no-location":
      return removeLocation(path, ctx);
    case "video-compress":
      return compressVideo(path, str(params, "preset", VIDEO_PRESETS[2].id), ctx);
    case "video-frames": {
      const info = await mediaInfo(path);
      return extractFrames(path, evenFrameTimes(info.duration, num(params, "count", 6)), ctx, {
        format: str(params, "format", "jpeg") === "png" ? "png" : "jpeg",
        quality,
      });
    }
    case "audio-bitrate":
      return audioBitrate(path, num(params, "kbps", 128), ctx);
  }
}

/** "Rotate · 90" style summary of a preset's parameters. */
export function describePreset(p: Pick<MediaPreset, "op" | "params">): string {
  const values = Object.values(p.params)
    .filter((v) => v !== "" && v !== false)
    .map(String);
  return [MEDIA_OPS[p.op].label, ...values].join(" · ");
}

function validatePreset(v: unknown): MediaPreset | undefined {
  if (!isRecord(v) || hasDangerousKey(v)) return undefined;
  if (typeof v.id !== "string" || !/^preset-[A-Za-z0-9-]{1,60}$/.test(v.id)) return undefined;
  if (typeof v.name !== "string" || !v.name.trim() || v.name.length > 80) return undefined;
  if (typeof v.op !== "string" || !(v.op in MEDIA_OPS)) return undefined;
  if (!isRecord(v.params)) return undefined;
  const params: MediaParams = {};
  for (const [k, val] of Object.entries(v.params)) {
    if (!/^[a-z]{1,20}$/i.test(k)) continue;
    if (
      typeof val === "string"
        ? val.length <= 200
        : typeof val === "number"
          ? Number.isFinite(val)
          : typeof val === "boolean"
    )
      params[k] = val as string | number | boolean;
  }
  return { id: v.id, name: v.name.trim(), op: v.op as MediaOpId, params };
}

export function validatePresets(v: unknown): MediaPreset[] {
  return Array.isArray(v)
    ? v
        .map(validatePreset)
        .filter((p): p is MediaPreset => Boolean(p))
        .slice(0, 200)
    : [];
}

export const mediaPresetsSpec: VersionedSpec<MediaPreset[]> = {
  key: "media-presets",
  version: 1,
  fallback: () => [],
  validate: (d) => (Array.isArray(d) ? validatePresets(d) : undefined),
};

export function createMediaPresetStore(storage: KeyValueStore) {
  return createVersionedStore(storage, mediaPresetsSpec);
}

export function newPreset(name: string, op: MediaOpId, params: MediaParams): MediaPreset {
  return { id: `preset-${randomUUID()}`, name: name.trim(), op, params };
}
