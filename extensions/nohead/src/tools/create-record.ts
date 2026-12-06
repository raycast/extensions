import type { Tool } from "@raycast/api"
import { liveFields } from "../lib/fields"
import { nohead } from "../lib/nohead"
import type { Change } from "../lib/permissions"
import { collectionsOf, projectAllowing, recordSummary } from "../lib/tools"
import { explain, parseData, shorten } from "../lib/tool-values"

type Input = {
  /** The project's ID, from get-projects. */
  projectId: string
  /** The collection's ID, from get-collections. */
  collectionId: string
  /**
   * The record's values as a JSON object keyed by field key, typed as
   * get-collections describes each field, e.g. {"title": "Hello", "tags":
   * ["news"]}. Fields left out stay empty.
   */
  data: string
  /** Whether to publish it at once. Only when the person asked to. */
  publish?: boolean
}

const allowing = (input: Input): Change[] => (input.publish ? ["records:write", "records:publish"] : ["records:write"])

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const data = parseData(input.data)
  // Before asking: a sign-in or role that can't create it says so instead.
  await projectAllowing(input.projectId, allowing(input))
  const collection = (await collectionsOf(input.projectId)).find((c) => c.id === input.collectionId)
  const fields = collection?.fields ?? []
  const names = new Map(liveFields(fields).map((f) => [f.key, f.name]))
  const what = collection ? `this ${collection.name} record` : "this record"
  return {
    message: input.publish ? `Create and publish ${what}?` : `Create ${what}?`,
    // Raycast shows the AI's summary in place of the message: what the
    // person agrees to is in these rows.
    info: [
      { name: "Collection", value: collection?.name },
      ...Object.entries(data).map(([key, value]) => ({
        name: names.get(key) ?? key,
        value: shorten(value, 120),
      })),
      ...(input.publish ? [{ name: "Publish", value: "At once" }] : []),
    ],
  }
}

/**
 * Creates a record in a collection, unpublished unless `publish` is set.
 * Read the collection's fields with get-collections first.
 */
export default async function tool(input: Input) {
  await projectAllowing(input.projectId, allowing(input))
  const data = parseData(input.data)
  const client = nohead(input.projectId)
  try {
    // Before the change, so a failed lookup can't hide a change that was made.
    const collections = await collectionsOf(input.projectId)
    const record = await client.records.create(input.collectionId, {
      data,
      publish: input.publish ?? false,
    })
    return recordSummary(
      record,
      collections.find((c) => c.id === record.collection_id)
    )
  } catch (error) {
    throw explain(error)
  }
}
