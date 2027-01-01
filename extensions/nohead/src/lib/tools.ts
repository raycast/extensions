// What the AI tools share: signing in, the projects they reach and what the
// sign-in and the person's role allow there, and records as they report them.
import type { Asset, Collection, Nohead, NoheadRecord } from "@nohead/sdk"
import { assetUrl, dimensions } from "./assets"
import { authorize, may, rememberRoles, signInAllows } from "./auth"
import { recordTitle } from "./fields"
import { listCollections, listOrganizations, listProjects, nohead, type Organization, type Project } from "./nohead"
import type { Change } from "./permissions"
import { explain } from "./tool-values"

/** A tool may be the first use of Nohead: it signs in, as a command would. */
export const signIn = () => authorize()

/** The projects Raycast may use, keeping what the role allows in each. */
export async function reachable(): Promise<{
  projects: Project[]
  organizations: Organization[]
}> {
  await signIn()
  const [projects, organizations] = await Promise.all([listProjects(), listOrganizations()])
  rememberRoles(organizations)
  return { projects, organizations }
}

/** A project to change, once the sign-in and the role allow the changes. */
export async function projectAllowing(projectId: string, changes: Change[]): Promise<Project> {
  const { projects } = await reachable()
  const project = projects.find((p) => p.id === projectId)
  if (!project) throw new Error(`Raycast can't reach the project ${projectId}; get-projects lists those it can.`)
  for (const change of changes)
    if (!may(change, project))
      throw new Error(
        signInAllows("records:write")
          ? "The person's role in this project's organization doesn't allow it."
          : "Raycast was connected to Nohead with read access only. Signing out of Nohead and in again, allowing “Change records and assets”, allows it."
      )
  return project
}

/** A record as the tools report it: what it is, where, and its link. */
export function recordSummary(record: NoheadRecord, collection: Collection | undefined) {
  return {
    id: record.id,
    title: recordTitle(collection?.fields, record),
    collection: collection?.name,
    collection_id: record.collection_id,
    published: Boolean(record.published_at),
    updated_at: record.updated_at,
    editor_url: record.editor_url,
  }
}

/** An asset as the tools report it: an asset field takes its `id`. */
export function assetSummary(asset: Asset) {
  const size = dimensions(asset)
  return {
    id: asset.id,
    filename: asset.filename,
    alt: asset.alt,
    content_type: asset.content_type,
    url: assetUrl(asset),
    width: size?.width ?? null,
    height: size?.height ?? null,
    duration_ms: asset.duration_ms,
  }
}

/**
 * A record as a confirmation shows it, once the sign-in and the role allow
 * the change: its collection and its title, so the person sees which record
 * they're agreeing to change.
 */
export async function recordToConfirm(
  projectId: string,
  recordId: string,
  options: { allowing: Change[]; rich_text?: "markdown" }
) {
  // Before asking: a sign-in or role that can't make it says so instead.
  await projectAllowing(projectId, options.allowing)
  const [record, collections] = await Promise.all([
    nohead(projectId).records.get(recordId, { rich_text: options.rich_text }),
    listCollections(projectId),
  ])
  const collection = collections.find((c) => c.id === record.collection_id)
  const fields = collection?.fields ?? []
  return {
    record,
    collection,
    fields,
    title: recordTitle(fields, record),
  }
}

/**
 * The confirmation of publishing or unpublishing a record: which record,
 * and where.
 */
export async function liveChangeToConfirm(input: { projectId: string; recordId: string }, verb: string) {
  const { collection, title } = await recordToConfirm(input.projectId, input.recordId, {
    allowing: ["records:publish"],
  })
  return {
    message: `${verb} “${title}”?`,
    info: [
      { name: "Record", value: title },
      { name: "Collection", value: collection?.name },
    ],
  }
}

/**
 * A change to a record, once the sign-in and the role allow it: the record
 * as changed, and as the tools report it. The collections load before the
 * change, so a failed lookup can't hide a change that was made.
 */
export async function changeRecord(
  projectId: string,
  allowing: Change[],
  change: (records: Nohead["records"]) => Promise<NoheadRecord>
) {
  await projectAllowing(projectId, allowing)
  try {
    const collections = await listCollections(projectId)
    const record = await change(nohead(projectId).records)
    const summary = recordSummary(
      record,
      collections.find((c) => c.id === record.collection_id)
    )
    return { record, summary }
  } catch (error) {
    throw explain(error)
  }
}
