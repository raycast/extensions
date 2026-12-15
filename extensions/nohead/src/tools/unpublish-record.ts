import type { Tool } from "@raycast/api"
import { changeRecord, liveChangeToConfirm } from "../lib/tools"

type Input = {
  /** The project's ID, from get-projects. */
  projectId: string
  /** The record's ID, from search-records. */
  recordId: string
}

export const confirmation: Tool.Confirmation<Input> = (input) => liveChangeToConfirm(input, "Unpublish")

/** Unpublishes a record: it stays, but isn't live. Only when asked to. */
export default async function tool(input: Input) {
  const { summary } = await changeRecord(input.projectId, ["records:publish"], (records) =>
    records.unpublish(input.recordId)
  )
  return summary
}
