import { listCollections, nohead, scheduleOf } from "../lib/nohead"
import { recordSummary, signIn } from "../lib/tools"

type Input = {
  /** The project's ID, from get-projects. */
  projectId: string
  /** The record's ID, from search-records. */
  recordId: string
}

/**
 * Reads a record whole: its data keyed by field key, rich text as Markdown,
 * its `revision`, which update-record needs, and when it publishes or
 * unpublishes on its own, if it's scheduled.
 */
export default async function tool(input: Input) {
  await signIn()
  const [record, collections, schedule] = await Promise.all([
    nohead(input.projectId).records.get(input.recordId, {
      rich_text: "markdown",
    }),
    listCollections(input.projectId),
    // The record without it, if it can't be read, saying so.
    scheduleOf(input.projectId, input.recordId).catch(() => "unknown" as const),
  ])
  const collection = collections.find((c) => c.id === record.collection_id)
  return {
    ...recordSummary(record, collection),
    revision: record.revision,
    published_at: record.published_at,
    schedule:
      schedule === "unknown"
        ? "Couldn't be read"
        : schedule && {
            publish_at: schedule.publish_at,
            unpublish_at: schedule.unpublish_at,
            last_error: schedule.last_error,
          },
    data: record.data,
  }
}
