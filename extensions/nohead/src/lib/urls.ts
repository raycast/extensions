import { DEFAULT_BASE_URL } from "@nohead/sdk"

/**
 * The web app beside an API: app.nohead.io for api.nohead.io, and a local
 * API's web app on the dev server's port.
 */
export function webOrigin(api: string): string {
  const url = new URL(api)
  if (url.hostname.startsWith("api.")) {
    url.hostname = `app.${url.hostname.slice("api.".length)}`
    return url.origin
  }
  return `${url.protocol}//${url.hostname}:5173`
}

/**
 * Where Raycast keeps the sign-in: "nohead" for Nohead's API, and one of
 * its own for each other API, such as a local one.
 */
export function providerId(api: string): string {
  if (api === DEFAULT_BASE_URL) return "nohead"
  return `nohead-${new URL(api).host.replace(/[^a-z0-9]+/gi, "-")}`
}

export function projectUrl(web: string, projectId: string): string {
  return `${web}/projects/${projectId}`
}

export function collectionUrl(
  web: string,
  projectId: string,
  collectionId: string
): string {
  return `${projectUrl(web, projectId)}/collections/${collectionId}`
}

export function newRecordUrl(
  web: string,
  projectId: string,
  collectionId: string
): string {
  return `${collectionUrl(web, projectId, collectionId)}/records/new`
}

export function assetsUrl(web: string, projectId: string): string {
  return `${projectUrl(web, projectId)}/assets`
}
