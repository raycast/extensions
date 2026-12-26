import type { Image } from "@raycast/api";

/** A tool icon from assets/tools, drawn by scripts/render-icons.swift in the same style as the command icons. */
export function toolIcon(name: string): Image.ImageLike {
  return { source: { light: `tools/${name}.png`, dark: `tools/${name}@dark.png` } };
}

/** Icons for the tools inside PDF Toolkit, keyed by the tool's id there. */
export const PDF_TOOL_ICONS: Record<string, string> = {
  merge: "pdf-merge",
  split: "pdf-split",
  extract: "pdf-extract",
  delete: "pdf-delete",
  reorder: "pdf-reorder",
  rotate: "pdf-rotate",
  compress: "pdf-compress",
  ocr: "pdf-ocr",
  images: "pdf-to-images",
  text: "pdf-text",
  "copy-text": "pdf-copy-text",
  protect: "pdf-protect",
  watermark: "pdf-watermark",
  numbers: "pdf-numbers",
  details: "pdf-details",
  fields: "pdf-fields",
  compare: "pdf-compare",
  "images-to-pdf": "pdf-from-images",
  "image-ocr": "image-ocr",
};

export const MEDIA_TOOL_ICONS: Record<string, string> = {
  rotate: "image-rotate",
  crop: "image-crop",
  border: "image-border",
  thumbs: "image-thumbnails",
  watermark: "image-watermark",
  "no-gps": "image-location",
  sheet: "image-contact-sheet",
  info: "image-info",
  palette: "image-palette",
  compress: "video-compress",
  "no-audio": "video-mute",
  "trim-v": "media-trim",
  "split-v": "media-split",
  frames: "video-frames",
  "info-v": "video-info",
  bitrate: "audio-bitrate",
  "trim-a": "media-trim",
  "split-a": "media-split",
  "info-a": "audio-info",
  artwork: "audio-artwork",
  normalize: "audio-normalize",
  waveform: "audio-waveform",
  tags: "audio-tags",
  fps: "video-fps",
  merge: "media-merge",
  preset: "media-preset",
};

export const SECURITY_TOOL_ICONS: Record<string, string> = {
  share: "secure-share",
  encrypt: "encrypt-image",
  permissions: "permissions",
  verify: "verify",
  privacy: "privacy-report",
  secrets: "scan-secrets",
  personal: "scan-personal",
  clean: "remove-metadata",
  redact: "redact",
  open: "open-encrypted",
  signature: "code-signature",
};
