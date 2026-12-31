import type { Tool } from "@raycast/api"
import { openAsBlob } from "node:fs"
import { formatBytes } from "../lib/assets"
import { nohead } from "../lib/nohead"
import { assetSummary, projectAllowing } from "../lib/tools"
import { explain, localFile } from "../lib/tool-values"

type Input = {
  /** The project's ID, from get-projects. */
  projectId: string
  /**
   * The file's absolute path on this computer, as Raycast gives it for a file
   * attached to the chat. One file per call.
   */
  path: string
  /** Alt text for an image or a video: what it shows, for people who can't see it. */
  alt?: string
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const file = localFile(input.path)
  // Before asking: a sign-in or role that can't upload says so instead.
  const project = await projectAllowing(input.projectId, ["assets:write"])
  return {
    message: `Upload “${file.name}” to ${project.name}?`,
    // Raycast shows the AI's summary in place of the message: what the
    // person agrees to is in these rows.
    info: [
      { name: "Project", value: project.name },
      { name: "File", value: file.path },
      { name: "Size", value: formatBytes(file.size) },
      ...(input.alt?.trim() ? [{ name: "Alt text", value: input.alt }] : []),
    ],
  }
}

/**
 * Uploads a file from this computer to a project's assets, such as one attached
 * to the chat. An asset field takes the returned `id`; rich text shows an
 * image or an MP4, M4V, MOV or WebM video by its `url`, both as `![alt](url)`,
 * on a line of its own, and links to any other file. Only when asked to.
 */
export default async function tool(input: Input) {
  const file = localFile(input.path)
  await projectAllowing(input.projectId, ["assets:write"])
  try {
    const asset = await nohead(input.projectId).assets.upload(await openAsBlob(file.path), {
      filename: file.name,
      alt: input.alt?.trim() || undefined,
    })
    return assetSummary(asset)
  } catch (error) {
    throw explain(error)
  }
}
