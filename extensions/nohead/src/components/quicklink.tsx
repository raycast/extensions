import { Action, Icon, List } from "@raycast/api"
import type { ReactNode } from "react"
import { messageOf, useCollections } from "../lib/data"
import { web, type Project } from "../lib/nohead"
import { useProjects } from "./projects"
import { CollectionRecords } from "./record-list"
import { Problem } from "./problem"

/**
 * What a quicklink opens in place of the projects: a project's assets in
 * Assets, or a collection's records in Records.
 */
export interface QuicklinkContext {
  projectId: string
  collectionId?: string
}

/** The quicklink's project, once loaded, or why it can't open. */
export function QuicklinkProject(props: {
  projectId: string
  /** What shows while the projects load. */
  loading: ReactNode
  children: (project: Project) => ReactNode
}) {
  const { projects, isLoading, error } = useProjects()
  const project = projects.find((p) => p.id === props.projectId)
  // As last loaded, when a refresh fails.
  if (project) return props.children(project)
  if (error)
    return (
      <Problem
        icon={Icon.Warning}
        title="Couldn’t load the project"
        description={messageOf(error)}
      />
    )
  if (isLoading) return props.loading
  return (
    <Problem
      icon={Icon.Lock}
      title="This quicklink’s project isn’t signed in"
      description="Sign out and sign in again, choosing the project, to use it."
    />
  )
}

/** A collection's records, from a quicklink. */
export function CollectionQuicklink(props: {
  project: Project
  collectionId: string
}) {
  const { data: collections, error } = useCollections(props.project.id)
  if (error)
    return (
      <Problem
        icon={Icon.Warning}
        title="Couldn’t load the collection"
        description={messageOf(error)}
      />
    )
  if (!collections) return <List isLoading />
  const collection = collections.find((c) => c.id === props.collectionId)
  if (!collection)
    return (
      <Problem
        icon={Icon.QuestionMarkCircle}
        title="This quicklink’s collection is gone"
        description="It was deleted, or you can no longer reach it. Make a new quicklink from its project."
        action={<Action.OpenInBrowser title="Open Nohead" url={web()} />}
      />
    )
  return (
    <CollectionRecords
      root
      project={props.project}
      collection={collection}
      collections={collections}
    />
  )
}
