import type { Collection, NoheadRecord } from "@nohead/sdk"
import { Detail, useNavigation } from "@raycast/api"
import { useState } from "react"
import { useCachedPromise } from "@raycast/utils"
import { recordTitle } from "../lib/fields"
import { nohead, type Project } from "../lib/nohead"
import { scheduleSummary } from "../lib/schedule"
import { expandable, namesOf, recordPreview } from "../lib/preview"
import { RecordActions } from "./record-actions"
import { RecordMetadata } from "./record-metadata"

/**
 * A record to read: its title at once from the list, then the rest loaded
 * afresh, with what its relation and asset fields point at, to name them,
 * and its rich text as Markdown.
 */
export function RecordPreview(props: {
  project: Project
  record: NoheadRecord
  collection?: Collection
  collections: Collection[]
  onChange: () => void
}) {
  const { pop } = useNavigation()
  const { project, collection, collections } = props
  const projectId = project.id
  // The list's copy, until this read or an earlier one's cache replaces it.
  const [listed] = useState(props.record)
  const {
    data: record,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async (projectId: string, id: string, expand: string[]) =>
      nohead(projectId).records.get(id, { rich_text: "markdown", expand }),
    [projectId, props.record.id, expandable(collection?.fields ?? [], collections, { richText: true })],
    { initialData: listed, keepPreviousData: true }
  )
  const { data: schedule, revalidate: reloadSchedule } = useCachedPromise(
    async (projectId: string, id: string) => nohead(projectId).records.getSchedule(id),
    [projectId, props.record.id],
    { onError: () => {} }
  )
  const scheduled = scheduleSummary(schedule)
  const fields = collection?.fields ?? []
  // The list's copy has rich text as plain text and what the record points
  // at by ID: only its title shows until this read is here, rather than
  // fields that change as it lands, unless the read failed.
  // useCachedPromise hands back `initialData` itself until then.
  const partial = record === listed && error === undefined
  const { markdown, labels } = partial
    ? { markdown: `# ${recordTitle(fields, record)}`, labels: [] }
    : recordPreview(fields, record, namesOf(record, collections))

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={collection ? `${project.name} / ${collection.name}` : project.name}
      markdown={markdown}
      metadata={
        // An empty sidebar holds its place, so the title doesn't move.
        partial ? (
          <Detail.Metadata>{null}</Detail.Metadata>
        ) : (
          <RecordMetadata record={record} labels={labels} scheduled={scheduled} />
        )
      }
      actions={
        <RecordActions
          project={project}
          record={record}
          collection={collection}
          collections={collections}
          inPreview
          onChange={() => {
            revalidate()
            reloadSchedule()
            props.onChange()
          }}
          onDeleted={() => {
            pop()
            props.onChange()
          }}
        />
      }
    />
  )
}
