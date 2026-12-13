import {
  Nohead,
  NotFoundError,
  type Collection,
  type ListMeta,
  type Organization,
  type Page,
  type Project,
  type RecordSchedule,
} from "@nohead/sdk"
import { accessToken, apiFetch } from "./auth"
import { API, CLIENT } from "./api"
import { webOrigin } from "./urls"

export type { Organization, Project }

/**
 * An SDK client for one of the projects the connection reaches, or for none,
 * to list them. Its requests carry the connection's current token, refreshed
 * as needed, and who's asking (Nohead-Client, in the API's logs).
 */
export function nohead(projectId?: string): Nohead {
  return new Nohead({
    apiKey: accessToken,
    // A revoked connection's token signs Raycast out.
    fetch: apiFetch,
    baseUrl: API,
    projectId,
    headers: { "Nohead-Client": CLIENT },
    warnings: false,
  })
}

/** The projects the person chose when signing in. */
export function listProjects(): Promise<Project[]> {
  return Array.fromAsync(nohead().projects.list({ limit: 100 }))
}

/** The organizations of those projects. */
export function listOrganizations(): Promise<Organization[]> {
  return Array.fromAsync(nohead().organizations.list({ limit: 100 }))
}

/** Every collection of a project, with their fields. */
export function listCollections(projectId: string): Promise<Collection[]> {
  return Array.fromAsync(nohead(projectId).collections.list())
}

/** A page of a list, as Raycast's pagination takes one. */
export function pageOf<T, Meta extends ListMeta>(page: Page<T, Meta>) {
  return { data: page.data, hasMore: page.hasNextPage(), cursor: page.meta.next_cursor ?? undefined }
}

export function web(): string {
  return webOrigin(API)
}

/**
 * A record's schedule, or null when it has none, which Nohead says with a
 * 404 `not_scheduled`: a record that isn't there is a 404 too, and fails.
 */
export function scheduleOf(projectId: string, recordId: string): Promise<RecordSchedule | null> {
  return nohead(projectId)
    .records.getSchedule(recordId)
    .catch((error: unknown) => {
      if (error instanceof NotFoundError && error.details.some((d) => d.code === "not_scheduled")) return null
      throw error
    })
}
