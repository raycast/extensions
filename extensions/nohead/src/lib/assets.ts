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

/** The videos WebKit plays where a page has an image. It doesn't play WebM there. */
const PLAYED_TYPES = new Set(["video/mp4", "video/x-m4v", "video/quicktime"])

/** The largest video to play, as WebKit shows nothing until it has it all. */
const PLAYED_BYTES = 20 * 1024 * 1024

/**
 * A video's URL where Raycast plays it in place of an image in Markdown,
 * muted and looping: on a Mac, which draws Markdown with WebKit. Raycast's
 * documentation doesn't mention it. On Windows it would be a broken image.
 */
export function playedUrl(asset: Asset): string | null {
  const plays = process.platform === "darwin" && PLAYED_TYPES.has(asset.content_type) && asset.byte_size <= PLAYED_BYTES
  return plays ? asset.media_url : null
}

/**
 * What an asset's preview shows: the image, a video playing where it can,
 * or its poster, at most 1600 pixels wide, or the preview Nohead made of
 * it; else just its name.
 */
export function previewMarkdown(asset: Asset): string {
  const text = linkText(asset)
  const src = playedUrl(asset) ?? resizedUrl(asset, 1600) ?? asset.image_url ?? asset.preview_url
  return src ? `![${text}](${src})` : `# ${asset.filename}`
}

/** The longest side of a video's poster, which is scaled down to it. */
const POSTER_SIZE = 2000

/**
 * An asset's width and height in pixels, where they're known. A video's are
 * its poster's: at the poster's longest, the video itself may be larger.
 */
export function dimensions(asset: Asset): { width: number; height: number } | null {
  const { width, height } = asset
  if (!width || !height) return null
  if (asset.content_type.startsWith("video/") && Math.max(width, height) >= POSTER_SIZE) return null
  return { width, height }
}

/** How long after its upload a video can still be expected to get a preview. */
const PREVIEW_EXPECTED_FOR = 60_000

/**
 * Whether one of these is a video uploaded in the last minute whose preview
 * isn't there yet: Nohead makes it after the upload. A video it can't read
 * never gets one.
 */
export function awaitsPreview(assets: Asset[]): boolean {
  return assets.some(
    (asset) =>
      asset.content_type.startsWith("video/") &&
      asset.media_url &&
      !asset.preview_url &&
      asset.uploaded_at &&
      // Whichever way this computer's clock is off.
      Math.abs(Date.now() - Date.parse(asset.uploaded_at)) < PREVIEW_EXPECTED_FOR
  )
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

/** An image, or a video's poster, resized, as WebP. */
export function resizedUrl(asset: Asset, width: number): string | null {
  const url = asset.image_url ?? asset.poster_url
  if (!url) return null
  // Never larger than the image itself.
  const fitted = asset.width ? Math.min(width, asset.width) : width
  return transformed(url, { width: fitted, format: "webp" })
}

/**
 * An image, or the preview Nohead made of a video, as a small square, cropped
 * to fill it, for an icon; else the file's preview as it is, if any.
 */
export function thumbnailUrl(asset: Asset): string | null {
  const url = asset.image_url ?? asset.preview_url
  const square =
    url &&
    transformed(url, {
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

/** A video's length as players show it: 1:22, or 1:02:03. */
export function formatLength(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  const two = (n: number) => String(n).padStart(2, "0")
  return hours ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`
}

/** What an asset's grid item says under its name: its size, then a video's length. */
export function assetSize(asset: Asset): string {
  const size = formatBytes(asset.byte_size)
  return asset.duration_ms ? `${size} · ${formatLength(asset.duration_ms)}` : size
}
