import { listCollections, nohead } from "../lib/nohead"
import { recordSummary, signIn } from "../lib/tools"
import { shortData } from "../lib/tool-values"

type Input = {
  /** The project's ID, from get-projects. */
  projectId: string
  /** Words to search for. Leave out to list a collection's latest records. */
  query?: string
  /**
   * A collection's ID, from get-collections, to search or list only its
   * records. Without one, a query searches every collection.
   */
  collectionId?: string
}

/** How many records one call returns. */
const LIMIT = 20

/**
 * Searches a project's records, or lists a collection's most recently
 * updated ones. Long values are cut short: get-record reads a record whole.
 */
export default async function tool(input: Input) {
  await signIn()
  const query = input.query?.trim()
  if (!query && !input.collectionId) throw new Error("Give a query, a collectionId, or both.")
  const client = nohead(input.projectId)
  const params = { limit: LIMIT, rich_text: "text" as const }
  const [page, collections] = await Promise.all([
    !input.collectionId
      ? client.search(query!, params)
      : query
        ? client.records.search(input.collectionId, query, params)
        : client.records.list(input.collectionId, {
            ...params,
            sort: "-updated_at",
          }),
    listCollections(input.projectId),
  ])
  const byId = new Map(collections.map((c) => [c.id, c]))
  return {
    records: page.data.map((record) => ({
      ...recordSummary(record, byId.get(record.collection_id)),
      data: shortData(record.data),
    })),
    more: page.hasNextPage(),
  }
}
