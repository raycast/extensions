import type { Asset } from "@nohead/sdk"
import { imageUrl } from "@nohead/sdk/images"

/** Where an asset is served: its image, video or audio, or the file. */
export function assetUrl(asset: Asset): string | null {
  return asset.image_url ?? asset.media_url ?? asset.file_url
}

/** An asset's name in Markdown link text: its alt text, else filename. */
function linkText(asset: Asset): string {
  return (asset.alt || asset.filename).replace(/[[\]]/g, "")
}

/** The videos that rich text in Nohead shows, by content type. */
const VIDEO_TYPES = new Set(["video/mp4", "video/x-m4v", "video/quicktime", "video/webm"])

/**
 * An asset as Markdown: an image, or a video that rich text in Nohead
 * shows, which reads the same syntax for both; anything else a link.
 */
export function assetMarkdown(asset: Asset): string | null {
  const url = assetUrl(asset)
  if (!url) return null
  const text = linkText(asset)
  const shown = asset.image_url || (asset.media_url && VIDEO_TYPES.has(asset.content_type))
  return shown ? `![${text}](${url})` : `[${text}](${url})`
}

/**
 * What an asset's preview shows: the image, at most 1600 pixels wide, or
 * the preview Nohead made of it; else just its name.
 */
export function previewMarkdown(asset: Asset): string {
  const text = linkText(asset)
  const src = asset.image_url ? (resizedUrl(asset, 1600) ?? asset.image_url) : asset.preview_url
  return src ? `![${text}](${src})` : `# ${asset.filename}`
}

const RESIZE_WIDTHS = [400, 800, 1200, 1600]

/**
 * Widths offered for an image's resized URL, as WebP: never wider than the
 * image itself, which takes the place of those it's narrower than.
 */
export function resizeWidths(asset: Asset): number[] {
  if (!asset.image_url) return []
  const own = asset.width ?? Infinity
  return [...new Set(RESIZE_WIDTHS.map((width) => Math.min(width, own)))]
}

/** An image URL transformed, or null where the helper can't transform it. */
function transformed(url: string, options: Parameters<typeof imageUrl>[1]): string | null {
  try {
    return imageUrl(url, options)
  } catch {
    return null
  }
}

export function resizedUrl(asset: Asset, width: number): string | null {
  if (!asset.image_url) return null
  // Never larger than the image itself.
  const fitted = asset.width ? Math.min(width, asset.width) : width
  return transformed(asset.image_url, { width: fitted, format: "webp" })
}

/**
 * An image as a small square, cropped to fill it, for an icon; else the
 * preview Nohead made of the file, if any.
 */
export function thumbnailUrl(asset: Asset): string | null {
  const square =
    asset.image_url &&
    transformed(asset.image_url, {
      width: 64,
      height: 64,
      fit: "cover",
      gravity: "sm",
      format: "webp",
    })
  return square || asset.preview_url
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`
}

/**
 * Whether an asset field takes a file of this type: its `accepted_types`
 * name MIME types or `type/*` wildcards, and none means any file.
 */
export function accepts(types: string[] | undefined, contentType: string): boolean {
  if (!types?.length) return true
  return types.some((type) => (type.endsWith("/*") ? contentType.startsWith(type.slice(0, -1)) : type === contentType))
}

/**
 * Whether an asset can be chosen for a field taking these types (any, when
 * none): an upload still pending, or one that failed, is refused on save.
 */
export function choosable(asset: Asset, types?: string[]): boolean {
  return asset.status === "ready" && accepts(types, asset.content_type)
}
