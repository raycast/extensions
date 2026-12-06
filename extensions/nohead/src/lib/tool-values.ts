import { ValidationError, type Field, type RecordData } from "@nohead/sdk"
import { realpathSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { basename, isAbsolute, join, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { liveFields } from "./fields"
import type { Schedule } from "./schedule"

/** How long a value runs in a list of records or a confirmation. */
const SHORT = 300

/**
 * A field as the AI needs it to read and write records: what its values
 * are and the rules they meet.
 */
export function describeField(field: Field) {
  const c = field.configuration as Record<string, unknown>
  const rules = Object.fromEntries(
    [
      "options",
      "format",
      "unique",
      "include_time",
      "target_collection_id",
      "accepted_types",
      "min",
      "max",
      "min_length",
      "max_length",
    ]
      .filter((key) => c[key] !== undefined && c[key] !== null)
      .map((key) => [key, c[key]])
  )
  return {
    key: field.key,
    name: field.name,
    type: field.type,
    multiple: field.multiple,
    required: field.required,
    description: (c.description as string | undefined) ?? undefined,
    ...rules,
  }
}

/** The fields of a collection still in use, described. */
export const describeFields = (fields: Field[]) =>
  liveFields(fields).map(describeField)

/** Record data written by the AI as a JSON object, keyed by field key. */
export function parseData(text: string | undefined): RecordData {
  if (text === undefined || text.trim() === "") return {}
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("`data` must be a JSON object keyed by field key.")
  }
  if (typeof data !== "object" || data === null || Array.isArray(data))
    throw new Error("`data` must be a JSON object keyed by field key.")
  return data as RecordData
}

/** A value cut to a line or two, for a list or a confirmation. */
export function shorten(value: unknown, length = SHORT): string {
  const text =
    value === null || value === undefined
      ? "—"
      : typeof value === "string"
        ? value
        : Array.isArray(value) && value.every((v) => typeof v !== "object")
          ? value.join(", ")
          : JSON.stringify(value)
  return text.length > length ? `${text.slice(0, length - 1)}…` : text
}

/** A record's data with long values cut, as a list carries many. */
export function shortData(data: RecordData): Record<string, string> {
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, shorten(value)])
  )
}

/**
 * An API error the AI can act on: a refused value names its field, so it
 * can correct it and try again.
 */
export function explain(error: unknown): Error {
  if (error instanceof ValidationError) {
    const fields = Object.entries(error.fieldErrors)
      .map(([key, message]) => `${key}: ${message}`)
      .join("; ")
    return new Error(fields ? `${error.message} (${fields})` : error.message)
  }
  return error instanceof Error ? error : new Error(String(error))
}

/** An ISO 8601 date and time, to the minute at least, with or without an offset. */
const DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/

/**
 * A time the AI wrote: an ISO 8601 date and time, read in the person's time
 * zone without an offset; "none" for no time; left out, undefined. A date
 * alone isn't one: JavaScript would read it as midnight in UTC.
 */
export function parseTime(
  text: string | undefined,
  name: string
): string | null | undefined {
  if (text === undefined || text.trim() === "") return undefined
  if (text.trim().toLowerCase() === "none") return null
  const at = new Date(text.trim())
  if (!DATE_TIME.test(text.trim()) || Number.isNaN(at.getTime()))
    throw new Error(
      `\`${name}\` must be a date and time like 2026-12-08T09:00, or "none".`
    )
  return at.toISOString()
}

/**
 * The whole schedule a change sets, as Nohead replaces it whole: the times
 * given, and the current ones where none is.
 */
export function nextSchedule(
  current: Schedule | null,
  times: { publishAt?: string; unpublishAt?: string },
  published = false
): Schedule {
  const publish = parseTime(times.publishAt, "publishAt")
  const unpublish = parseTime(times.unpublishAt, "unpublishAt")
  if (publish === undefined && unpublish === undefined)
    throw new Error(
      'Give `publishAt` or `unpublishAt`; "none" for both cancels the schedule.'
    )
  // As Nohead's Schedule dialog offers only unpublishing a live record.
  if (published && publish)
    throw new Error("It's published already: give only `unpublishAt`.")
  return {
    publish_at: publish === undefined ? (current?.publish_at ?? null) : publish,
    unpublish_at:
      unpublish === undefined ? (current?.unpublish_at ?? null) : unpublish,
  }
}

/** Where apps keep their settings and sign-ins: a Mac's, and Windows'. */
const APP_FOLDERS = ["Library", "AppData"]

/**
 * Where uploads never come from: hidden files and folders, and the folders
 * apps keep theirs in, in any case, as the disk ignores it.
 */
function offLimits(path: string): boolean {
  const lower = path.toLowerCase()
  return (
    path.split(sep).some((part) => part.startsWith(".")) ||
    APP_FOLDERS.some((folder) =>
      lower.startsWith(join(homedir(), folder).toLowerCase() + sep)
    )
  )
}

/**
 * A file on this computer the AI named to upload, as Raycast gives it the
 * path of one attached to the chat: an absolute path, one in the home folder
 * (~/…), or a file URL. Hidden files, like keys and settings, and those in
 * ~/Library or ~/AppData, where apps keep theirs, aren't, through a link
 * either: no one uploads those to a site, and a page the AI read might ask
 * it to.
 */
export function localFile(text: string): {
  path: string
  name: string
  size: number
} {
  const trimmed = text.trim()
  const path = trimmed.startsWith("file:")
    ? fileURLToPath(trimmed)
    : trimmed.startsWith("~/")
      ? join(homedir(), trimmed.slice(2))
      : trimmed
  if (!isAbsolute(path))
    throw new Error("`path` must be a file's absolute path on this computer.")
  const refused = new Error(
    "Hidden files, and files in hidden folders, ~/Library or ~/AppData, aren't uploaded."
  )
  if (offLimits(path)) throw refused
  let real: string
  let size: number
  try {
    real = realpathSync(path)
    const stats = statSync(real)
    if (!stats.isFile()) throw new Error("not a file")
    size = stats.size
  } catch {
    throw new Error(`There's no file at ${path}.`)
  }
  if (offLimits(real)) throw refused
  return { path, name: basename(path), size }
}
