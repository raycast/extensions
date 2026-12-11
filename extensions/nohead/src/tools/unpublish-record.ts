import type { Tool } from "@raycast/api"
import { nohead } from "../lib/nohead"
import { collectionsOf, projectAllowing, recordSummary, recordToConfirm } from "../lib/tools"
import { explain } from "../lib/tool-values"

type Input = {
  /** The project's ID, from get-projects. */
  projectId: string
  /** The record's ID, from search-records. */
  recordId: string
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const { collection, title } = await recordToConfirm(input.projectId, input.recordId, {
    allowing: ["records:publish"],
  })
  return {
    message: `Unpublish “${title}”?`,
    info: [
      { name: "Record", value: title },
      { name: "Collection", value: collection?.name },
    ],
  }
}

/** Unpublishes a record: it stays, but isn't live. Only when asked to. */
export default async function tool(input: Input) {
  await projectAllowing(input.projectId, ["records:publish"])
  try {
    // Before the change, so a failed lookup can't hide a change that was made.
    const collections = await collectionsOf(input.projectId)
    const record = await nohead(input.projectId).records.unpublish(input.recordId)
    return recordSummary(
      record,
      collections.find((c) => c.id === record.collection_id)
    )
  } catch (error) {
    throw explain(error)
  }
}
