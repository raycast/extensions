/** Conversions a workflow step can ask for, independent of any particular file. */
export const WORKFLOW_CONVERSIONS: { id: string; label: string }[] = [
  { id: "image:resize", label: "Resize Images" },
  { id: "image:strip-metadata", label: "Remove Image Metadata" },
  { id: "image:optimize", label: "Optimize Images" },
  { id: "image:png", label: "Image → PNG" },
  { id: "image:jpg", label: "Image → JPEG" },
  { id: "image:heic", label: "Image → HEIC" },
  { id: "image:avif", label: "Image → AVIF" },
  { id: "image:webp", label: "Image → WebP (cwebp)" },
  { id: "image:pdf", label: "Image → PDF" },
  { id: "doc:pdf", label: "Document → PDF" },
  { id: "doc:html", label: "Document → HTML" },
  { id: "doc:md", label: "Document → Markdown" },
  { id: "doc:docx", label: "Document → Word" },
  { id: "doc:rtf", label: "Document → RTF" },
  { id: "doc:txt", label: "Document → Plain Text" },
  { id: "data:json", label: "Data → JSON" },
  { id: "data:yaml", label: "Data → YAML" },
  { id: "data:csv", label: "Data → CSV" },
  { id: "video:mp4", label: "Video → MP4" },
  { id: "video:hevc", label: "Video → HEVC" },
  { id: "video:1080p", label: "Video → 1080p" },
  { id: "video:720p", label: "Video → 720p" },
  { id: "video:gif", label: "Video → GIF (ffmpeg)" },
  { id: "video:m4a", label: "Video → Audio (M4A)" },
  { id: "audio:m4a", label: "Audio → M4A" },
  { id: "audio:mp3", label: "Audio → MP3 (ffmpeg)" },
  { id: "audio:wav", label: "Audio → WAV" },
  { id: "audio:flac", label: "Audio → FLAC" },
];

export function conversionLabel(id: string): string {
  return WORKFLOW_CONVERSIONS.find((c) => c.id === id)?.label ?? id;
}
