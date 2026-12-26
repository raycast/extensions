import type { AssetKind } from "@nohead/sdk"
import { choosable } from "../lib/assets"
import { nohead } from "../lib/nohead"
import { assetSummary, signIn } from "../lib/tools"

type Input = {
  /** The project's ID, from get-projects. */
  projectId: string
  /** Words in the filename or alt text. Leave out for the newest assets. */
  query?: string
  /** Only one kind: "image", "video", "audio", "document" or "other". */
  kind?: string
}

const KINDS: AssetKind[] = ["image", "video", "audio", "document", "other"]

/**
 * Searches a project's images, videos and other files, newest first, up to
 * 20: `more` says there are others. An asset field takes an asset's `id`;
 * rich text shows an image or an MP4, M4V, MOV or WebM video by its `url`,
 * both as `![alt](url)`, on a line of its own, and links to any other file.
 * Only uploaded ones: an upload still pending, or one that failed, can't be
 * used.
 */
export default async function tool(input: Input) {
  await signIn()
  const kind = KINDS.find((k) => k === input.kind)
  const page = await nohead(input.projectId).assets.list({
    q: input.query?.trim() || undefined,
    kind,
    limit: 20,
  })
  return { assets: page.data.filter((a) => choosable(a)).map(assetSummary), more: page.hasNextPage() }
}
