import { APIError, type Collection } from "@nohead/sdk"
import { showFailureToast, useCachedPromise } from "@raycast/utils"
import { nohead } from "./nohead"

/** A project's collections, with their fields. */
export function useCollections(projectId: string) {
  return useCachedPromise(
    async (id: string) => {
      const collections: Collection[] = []
      for await (const collection of nohead(id).collections.list())
        collections.push(collection)
      return collections
    },
    [projectId]
  )
}

/** What went wrong, in the API's own words when it said something. */
export function messageOf(error: unknown): string {
  if (error instanceof APIError) return error.apiMessage || error.message
  return error instanceof Error ? error.message : String(error)
}

/**
 * A failure's toast, in the API's own words, with Raycast's action to
 * report it.
 */
export async function showFailure(title: string, error: unknown) {
  await showFailureToast(error, { title, message: messageOf(error) })
}
