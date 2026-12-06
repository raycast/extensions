import type { Tool } from "@raycast/api"
import { nohead, scheduleOf } from "../lib/nohead"
import { scheduleSummary } from "../lib/schedule"
import { projectAllowing, recordToConfirm } from "../lib/tools"
import { explain, nextSchedule } from "../lib/tool-values"

type Input = {
  /** The project's ID, from get-projects. */
  projectId: string
  /** The record's ID, from search-records. */
  recordId: string
  /**
   * When to publish it, only if it's unpublished: a date and time in the
   * person's time zone, like 2026-12-08T09:00, or "none" to cancel it.
   * Left out, the current one stays.
   */
  publishAt?: string
  /**
   * When to unpublish it, as publishAt, or "none" to cancel it. Left out,
   * the current one stays.
   */
  unpublishAt?: string
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const [{ record, title }, current] = await Promise.all([
    recordToConfirm(input.projectId, input.recordId, {
      allowing: ["records:publish"],
    }),
    scheduleOf(input.projectId, input.recordId),
  ])
  const next = scheduleSummary(
    nextSchedule(current, input, Boolean(record.published_at))
  )
  return {
    message: next
      ? `Schedule “${title}”?`
      : `Cancel the schedule of “${title}”?`,
    info: [
      { name: "Record", value: title },
      { name: "Now", value: scheduleSummary(current) ?? "Not scheduled" },
      ...(next ? [{ name: "Then", value: next }] : []),
    ],
  }
}

/**
 * Sets when a record publishes or unpublishes on its own, within a minute
 * of the time; "none" for both cancels its schedule. Only when asked to.
 */
export default async function tool(input: Input) {
  await projectAllowing(input.projectId, ["records:publish"])
  const records = nohead(input.projectId).records
  try {
    const [record, current] = await Promise.all([
      records.get(input.recordId),
      scheduleOf(input.projectId, input.recordId),
    ])
    const next = nextSchedule(current, input, Boolean(record.published_at))
    const schedule =
      next.publish_at || next.unpublish_at
        ? await records.schedule(input.recordId, next)
        : await records.unschedule(input.recordId)
    return {
      publish_at: schedule.publish_at,
      unpublish_at: schedule.unpublish_at,
      summary: scheduleSummary(schedule) ?? "Not scheduled",
    }
  } catch (error) {
    throw explain(error)
  }
}
