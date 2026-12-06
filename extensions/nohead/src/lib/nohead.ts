import {
  Nohead,
  NotFoundError,
  type Organization,
  type Project,
  type RecordSchedule,
} from "@nohead/sdk"
import { accessToken } from "./auth"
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
    baseUrl: API,
    projectId,
    headers: { "Nohead-Client": CLIENT },
    warnings: false,
  })
}

/** The projects the person chose when signing in. */
export function listProjects(): Promise<Project[]> {
  return all(nohead().projects.list({ limit: 100 }))
}

/** The organizations of those projects. */
export function listOrganizations(): Promise<Organization[]> {
  return all(nohead().organizations.list({ limit: 100 }))
}

/** Every item of a list, page after page. */
async function all<T>(items: AsyncIterable<T>): Promise<T[]> {
  const list: T[] = []
  for await (const item of items) list.push(item)
  return list
}

export function web(): string {
  return webOrigin(API)
}

/** A record's schedule, or null when it has none, which Nohead says with a 404. */
export function scheduleOf(
  projectId: string,
  recordId: string
): Promise<RecordSchedule | null> {
  return nohead(projectId)
    .records.getSchedule(recordId)
    .catch((error: unknown) => {
      if (error instanceof NotFoundError) return null
      throw error
    })
}
