import { listCollections } from "../lib/nohead"
import { signIn } from "../lib/tools"
import { describeFields } from "../lib/tool-values"

type Input = {
  /** The project's ID, from get-projects. */
  projectId: string
}

/**
 * Lists a project's collections and each one's fields: a record's `data`
 * is keyed by these field keys. Values by field type: text, long_text and
 * rich_text (Markdown) are strings; integer and decimal numbers; date
 * "YYYY-MM-DD", or ISO 8601 with an offset where `include_time` is set;
 * boolean true or false; enum one of `options`; relation a record ID of the
 * `target_collection_id` collection; asset an asset ID (search-assets);
 * json any JSON. A `multiple` field takes an array of these.
 */
export default async function tool(input: Input) {
  await signIn()
  const collections = await listCollections(input.projectId)
  return collections.map((collection) => ({
    id: collection.id,
    name: collection.name,
    description: collection.description,
    fields: describeFields(collection.fields),
  }))
}
