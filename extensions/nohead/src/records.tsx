import type { Collection } from "@nohead/sdk"
import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  type LaunchProps,
} from "@raycast/api"
import { withAccessToken } from "@raycast/utils"
import { useState } from "react"
import {
  CollectionQuicklink,
  QuicklinkProject,
  type QuicklinkContext,
} from "./components/quicklink"
import { CollectionActions } from "./components/record-actions"
import {
  CollectionRecords,
  RecordItem,
  useRecords,
  useShowingDetail,
} from "./components/record-list"
import { ProjectsOr } from "./components/projects"
import { Failure } from "./components/problem"
import { SignOutAction } from "./components/sign-out-action"
import { authorize, mayInNohead } from "./lib/auth"
import { useCollections } from "./lib/data"
import { web, type Project } from "./lib/nohead"
import { collectionUrl, projectUrl } from "./lib/urls"

/**
 * A project's collections, each opening its records; typing searches the
 * records of every collection.
 */
function ProjectRecords(props: {
  project: Project
  /** The command's first screen, which Raycast titles. */
  root?: boolean
}) {
  const { project } = props
  const projectId = project.id
  const {
    data: collections = [],
    isLoading: loadingCollections,
    error: collectionsError,
    revalidate: reloadCollections,
  } = useCollections(projectId)
  const [query, setQuery] = useState("")
  const [showingDetail, setShowingDetail] = useShowingDetail()
  const searching = query.trim() !== ""
  const {
    data: records = [],
    isLoading,
    error,
    revalidate,
    pagination,
  } = useRecords(projectId, query, { execute: searching })

  const byId = new Map(collections.map((c) => [c.id, c]))
  const words = query.trim().toLowerCase()
  const shownCollections = searching
    ? collections.filter((c) => c.name.toLowerCase().includes(words))
    : collections
  const shownRecords = searching ? records : []
  const failure = collectionsError ?? (searching ? error : undefined)
  const canMake = mayInNohead("schema:write", project)

  return (
    <List
      navigationTitle={props.root ? undefined : project.name}
      isLoading={loadingCollections || (searching && isLoading)}
      pagination={searching ? pagination : undefined}
      isShowingDetail={showingDetail && shownRecords.length > 0}
      searchBarPlaceholder={`Search records in ${project.name}`}
      onSearchTextChange={setQuery}
      throttle
    >
      {failure ? (
        <Failure
          title={
            searching ? "Couldn’t search records" : "Couldn’t load collections"
          }
          error={failure}
        />
      ) : searching || !loadingCollections ? (
        <List.EmptyView
          icon={searching ? Icon.MagnifyingGlass : Icon.Folder}
          title={searching ? "No matching records" : "No collections yet"}
          description={
            searching
              ? "Search covers the collections with searchable fields."
              : canMake
                ? "Make one in Nohead, and its records show here."
                : "Collections made in Nohead show here."
          }
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title={
                  canMake ? "Create Collection in Nohead" : "Open in Nohead"
                }
                icon={canMake ? Icon.NewFolder : Icon.Globe}
                url={projectUrl(web(), projectId)}
              />
            </ActionPanel>
          }
        />
      ) : null}
      <List.Section title="Collections">
        {shownCollections.map((collection) => (
          <CollectionItem
            key={collection.id}
            project={project}
            collection={collection}
            collections={collections}
            onRefresh={reloadCollections}
          />
        ))}
      </List.Section>
      <List.Section title="Records">
        {shownRecords.map((record) => (
          <RecordItem
            key={record.id}
            project={project}
            record={record}
            collection={byId.get(record.collection_id)}
            collections={collections}
            onChange={revalidate}
            showingDetail={showingDetail}
            onToggleDetail={() => setShowingDetail(!showingDetail)}
            showCollection
          />
        ))}
      </List.Section>
    </List>
  )
}

function CollectionItem(props: {
  project: Project
  collection: Collection
  collections: Collection[]
  onRefresh: () => void
}) {
  const { project, collection, collections } = props
  const projectId = project.id
  return (
    <List.Item
      icon={Icon.Folder}
      title={collection.name}
      subtitle={collection.description ?? undefined}
      detail={
        <List.Item.Detail
          markdown={`# ${collection.name}\n\n${collection.description ?? ""}`}
        />
      }
      actions={
        <ActionPanel title={collection.name}>
          <ActionPanel.Section>
            <Action.Push
              title="Show Records"
              icon={Icon.List}
              target={
                <CollectionRecords
                  project={project}
                  collection={collection}
                  collections={collections}
                />
              }
            />
            <Action.OpenInBrowser
              title="Open in Nohead"
              url={collectionUrl(web(), projectId, collection.id)}
            />
            {mayInNohead("schema:write", project) && (
              <Action.OpenInBrowser
                title="Create Collection in Nohead"
                icon={Icon.NewFolder}
                url={projectUrl(web(), projectId)}
              />
            )}
          </ActionPanel.Section>
          <CollectionActions
            project={project}
            collection={collection}
            collections={collections}
            withOpen={false}
          />
          <ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={props.onRefresh}
            />
            <SignOutAction />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  )
}

/** The projects, or the collection a quicklink opens. */
function Command(
  props: LaunchProps<{ launchContext?: Partial<QuicklinkContext> }>
) {
  const { projectId, collectionId } = props.launchContext ?? {}
  if (projectId && collectionId)
    return (
      <QuicklinkProject projectId={projectId} loading={<List isLoading />}>
        {(project) => (
          <CollectionQuicklink project={project} collectionId={collectionId} />
        )}
      </QuicklinkProject>
    )
  return (
    <ProjectsOr actionTitle="Show Collections">
      {(project, root) => <ProjectRecords project={project} root={root} />}
    </ProjectsOr>
  )
}

export default withAccessToken({ authorize })(Command)
