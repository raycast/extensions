import { Action, type Tool } from "@raycast/api"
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
  const { record, collection, title } = await recordToConfirm(input.projectId, input.recordId, {
    allowing: ["records:write"],
  })
  return {
    style: Action.Style.Destructive,
    message: record.published_at
      ? `Delete “${title}”? It’s published: it goes offline. Nohead keeps it for 30 days, when it can be restored.`
      : `Delete “${title}”? Nohead keeps it for 30 days, when it can be restored.`,
    // Raycast shows the AI's summary in place of the message: what the
    // person agrees to is in these rows.
    info: [
      { name: "Record", value: title },
      { name: "Collection", value: collection?.name },
      ...(record.published_at ? [{ name: "Published", value: "Yes: it goes offline" }] : []),
      { name: "Restore", value: "Within 30 days" },
    ],
  }
}

/**
 * Deletes a record, taking it offline if it's published. Nohead keeps it
 * until `purge_after`, when it can be restored in Nohead. Only when asked to.
 */
export default async function tool(input: Input) {
  await projectAllowing(input.projectId, ["records:write"])
  try {
    // Before the change, so a failed lookup can't hide a change that was made.
    const collections = await collectionsOf(input.projectId)
    const record = await nohead(input.projectId).records.delete(input.recordId)
    return {
      ...recordSummary(
        record,
        collections.find((c) => c.id === record.collection_id)
      ),
      published: false,
      deleted_at: record.deleted_at,
      purge_after: record.purge_after,
    }
  } catch (error) {
    throw explain(error)
  }
}
