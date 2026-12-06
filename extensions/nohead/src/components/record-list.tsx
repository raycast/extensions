import type { Collection, NoheadRecord, ScheduledChange } from "@nohead/sdk"
import { ActionPanel, Color, Icon, List } from "@raycast/api"
import { useCachedPromise, useCachedState } from "@raycast/utils"
import { useMemo, useRef, useState } from "react"
import { coverField, liveFields, recordTitle } from "../lib/fields"
import { nohead, type Project } from "../lib/nohead"
import { scheduleSummary, schedulesOf, type Schedule } from "../lib/schedule"
import { expandable, fieldLabel, namesOf, picturesOf } from "../lib/preview"
import { assetIcon } from "./assets"
import { CollectionActions, RecordActions } from "./record-actions"
import { RecordMetadata } from "./record-metadata"
import { Failure } from "./problem"

const LIMIT = 50

/**
 * A project's records, a page at a time as the list scrolls: with no
 * words, one collection's latest; otherwise a search, of one collection
 * or all of them with searchable fields. One collection's embed what
 * `expand` names; a search of all of them can't.
 */
export function useRecords(
  projectId: string,
  query: string,
  options: {
    collection?: { id: string; expand: string[] }
    /** Whether to load them at all, as the project's screen only searches. */
    execute?: boolean
  } = {}
) {
  const abortable = useRef<AbortController>(null)
  const { collection, execute = true } = options
  return useCachedPromise(
    (projectId: string, q: string, collectionId: string, expand: string[]) =>
      async ({ cursor }: { cursor?: string }) => {
        const client = nohead(projectId)
        const request = { signal: abortable.current?.signal }
        // Rich text as plain text, for the details' one line per field.
        const params = { limit: LIMIT, cursor, rich_text: "text" as const }
        const page = !collectionId
          ? await client.search(q, params, request)
          : q
            ? await client.records.search(
                collectionId,
                q,
                { ...params, expand },
                request
              )
            : await client.records.list(
                collectionId,
                { ...params, expand, sort: "-updated_at" },
                request
              )
        return {
          data: page.data,
          hasMore: page.meta.has_more,
          cursor: page.meta.next_cursor ?? undefined,
        }
      },
    [projectId, query.trim(), collection?.id ?? "", collection?.expand ?? []],
    { execute, keepPreviousData: true, abortable }
  )
}

/**
 * When a collection's records publish or unpublish on their own, by
 * record: its scheduled changes, every page.
 */
function useSchedules(projectId: string, collectionId: string) {
  const { data: changes = [], revalidate } = useCachedPromise(
    async (projectId: string, collectionId: string) => {
      const all: ScheduledChange[] = []
      const pages = nohead(projectId).records.scheduledChanges(collectionId, {
        limit: 100,
      })
      for await (const change of pages) all.push(change)
      return all
    },
    [projectId, collectionId],
    // The records show without their schedules if these fail.
    { onError: () => {} }
  )
  const schedules = useMemo(() => schedulesOf(changes), [changes])
  return { schedules, revalidate }
}

/** Whether the lists show each record's fields beside it. */
export function useShowingDetail() {
  return useCachedState("records-detail", false)
}

/** One collection's records, newest first, with a search of its own. */
export function CollectionRecords(props: {
  project: Project
  collection: Collection
  collections: Collection[]
  /** The command's first screen, from a quicklink, which Raycast titles. */
  root?: boolean
}) {
  const { project, collection, collections } = props
  const projectId = project.id
  const [query, setQuery] = useState("")
  const [showingDetail, setShowingDetail] = useShowingDetail()
  const {
    data: records = [],
    isLoading,
    error,
    revalidate,
    pagination,
  } = useRecords(projectId, query, {
    collection: {
      id: collection.id,
      // Each record's cover, for its icon; what else it points at only for
      // the details: a page with a gallery a record embeds is many times
      // the size.
      expand: showingDetail
        ? expandable(collection.fields, collections)
        : [coverField(collection.fields)?.key ?? []].flat(),
    },
  })
  const { schedules, revalidate: reloadSchedules } = useSchedules(
    projectId,
    collection.id
  )

  return (
    <List
      navigationTitle={props.root ? undefined : project.name}
      isLoading={isLoading}
      pagination={pagination}
      isShowingDetail={showingDetail && records.length > 0}
      searchBarPlaceholder={`Search records in ${collection.name}`}
      onSearchTextChange={setQuery}
      throttle
    >
      {error ? (
        <Failure title="Couldn’t load records" error={error} />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={query ? "No matching records" : "No records yet"}
          actions={
            <ActionPanel>
              <CollectionActions
                project={project}
                collection={collection}
                collections={collections}
                onCreated={revalidate}
              />
            </ActionPanel>
          }
        />
      )}
      {/* Titled, as the project's screen is, so the list starts where its
          did; and saying the order, which nothing else does. */}
      <List.Section title={query.trim() ? "Records" : "Recently Updated"}>
        {records.map((record) => (
          <RecordItem
            key={record.id}
            project={project}
            record={record}
            collection={collection}
            collections={collections}
            schedule={schedules.get(record.id)}
            onChange={() => {
              revalidate()
              reloadSchedules()
            }}
            showingDetail={showingDetail}
            onToggleDetail={() => setShowingDetail(!showingDetail)}
          />
        ))}
      </List.Section>
    </List>
  )
}

/** A record in a list, named by its collection where records are mixed. */
export function RecordItem(props: {
  project: Project
  record: NoheadRecord
  collection?: Collection
  collections: Collection[]
  /** When it publishes or unpublishes on its own, where the list knows. */
  schedule?: Schedule
  onChange: () => void
  showingDetail: boolean
  onToggleDetail: () => void
  showCollection?: boolean
}) {
  const { record, collection, showingDetail } = props
  const scheduled = scheduleSummary(props.schedule)
  const cover = coverField(collection?.fields)
  const picture = cover && picturesOf(record, cover)[0]?.asset
  return (
    <List.Item
      icon={picture ? assetIcon(picture) : Icon.Document}
      title={recordTitle(collection?.fields, record)}
      subtitle={props.showCollection ? collection?.name : undefined}
      accessories={
        showingDetail
          ? undefined
          : [
              // Before the status, so the badges and dates line up.
              ...(scheduled
                ? [{ icon: Icon.Calendar, tooltip: scheduled }]
                : []),
              record.published_at
                ? { tag: { value: "Published", color: Color.Green } }
                : { tag: { value: "Unpublished", color: Color.SecondaryText } },
              { date: new Date(record.updated_at), tooltip: "Updated" },
            ]
      }
      detail={
        <RecordDetail
          record={record}
          collection={collection}
          collections={props.collections}
          scheduled={scheduled}
          showCollection={props.showCollection}
        />
      }
      actions={
        <RecordActions
          project={props.project}
          record={record}
          collection={collection}
          collections={props.collections}
          onChange={props.onChange}
          showingDetail={showingDetail}
          onToggleDetail={props.onToggleDetail}
        />
      }
    />
  )
}

function RecordDetail(props: {
  record: NoheadRecord
  collection?: Collection
  collections: Collection[]
  scheduled: string | null
  /** In a project's search, whose title names no collection. */
  showCollection?: boolean
}) {
  const { record } = props
  const names = namesOf(record, props.collections)
  // Every field, each a line at most, as the panel is narrow.
  const labels = liveFields(props.collection?.fields ?? []).map((field) =>
    fieldLabel(field, record, names, 200)
  )
  return (
    <List.Item.Detail
      metadata={
        <RecordMetadata
          record={record}
          labels={labels}
          scheduled={props.scheduled}
          collection={
            props.showCollection
              ? (props.collection?.name ?? record.collection_id)
              : undefined
          }
        />
      }
    />
  )
}
