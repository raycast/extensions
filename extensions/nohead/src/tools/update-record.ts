import { PreconditionFailedError } from "@nohead/sdk"
import type { Tool } from "@raycast/api"
import { liveFields } from "../lib/fields"
import type { Change } from "../lib/permissions"
import { listCollections, nohead } from "../lib/nohead"
import { projectAllowing, recordSummary, recordToConfirm } from "../lib/tools"
import { explain, parseData, shorten } from "../lib/tool-values"

type Input = {
  /** The project's ID, from get-projects. */
  projectId: string
  /** The record's ID, from search-records. */
  recordId: string
  /** The record's `revision`, from get-record, as it was read. */
  revision: number
  /**
   * Only the fields to change, as a JSON object keyed by field key, typed
   * as get-collections describes each field; null clears a field. Fields
   * left out keep their values.
   */
  data: string
  /** Whether to publish the record once changed. Only when asked to. */
  publish?: boolean
}

const allowing = (input: Input): Change[] => (input.publish ? ["records:write", "records:publish"] : ["records:write"])

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const data = parseData(input.data)
  const changes = Object.keys(data).length > 0
  // Nothing to change or publish: nothing to confirm.
  if (!changes && !input.publish) return undefined
  const { record, fields, title } = await recordToConfirm(input.projectId, input.recordId, {
    allowing: allowing(input),
    rich_text: "markdown",
  })
  const names = new Map(liveFields(fields).map((f) => [f.key, f.name]))
  return {
    message: !changes
      ? `Publish “${title}”?`
      : input.publish
        ? `Change and publish “${title}”?`
        : record.published_at
          ? `Change “${title}”? It’s published: the change goes live.`
          : `Change “${title}”?`,
    // Raycast shows the AI's summary in place of the message: what the
    // person agrees to is in these rows.
    info: [
      { name: "Record", value: title },
      ...Object.entries(data).map(([key, value]) => ({
        name: names.get(key) ?? key,
        value: `${shorten(record.data[key], 60)} → ${shorten(value, 60)}`,
      })),
      ...(input.publish
        ? [{ name: "Publish", value: "At once" }]
        : record.published_at
          ? [{ name: "Published", value: "Yes: the change goes live at once" }]
          : []),
    ],
  }
}

/**
 * Changes some of a record's fields, and publishes it if `publish` is set.
 * Read it with get-record first: the change is refused if the record
 * changed since that revision.
 */
export default async function tool(input: Input) {
  await projectAllowing(input.projectId, allowing(input))
  const data = parseData(input.data)
  const records = nohead(input.projectId).records
  const changes = Object.keys(data).length > 0
  try {
    // Before the change, so a failed lookup can't hide a change that was made.
    const collections = await listCollections(input.projectId)
    let record = changes ? await records.update(input.recordId, { data }, { ifMatch: input.revision }) : undefined
    if (input.publish) {
      // The revision just saved, or, publishing alone, the one the AI read.
      const saved = record
      record = await records
        .publish(input.recordId, {
          ifMatch: saved?.revision ?? input.revision,
        })
        .catch((error: unknown) => {
          if (!saved) throw error
          throw new Error(
            `The change was saved as revision ${saved.revision}, but publishing failed: ${explain(error).message}`
          )
        })
    }
    record ??= await records.get(input.recordId)
    return recordSummary(
      record,
      collections.find((c) => c.id === record.collection_id)
    )
  } catch (error) {
    if (error instanceof PreconditionFailedError)
      throw new Error(
        "The record changed since that revision. Read it again with get-record, then retry with its new revision."
      )
    throw explain(error)
  }
}
