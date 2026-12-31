import type { Asset, Collection, Field, NoheadRecord, RecordData } from "@nohead/sdk"
import { formatLength, playedUrl, resizedUrl } from "./assets"
import { dateValue, numberValue } from "./format"
import { coverField, liveFields, recordTitle, titleField } from "./fields"

/**
 * Up to five relation and asset fields embed what they point at; a
 * related record's cover counts as one more.
 */
const MAX_EXPAND = 5

/**
 * The relation and asset fields to expand when loading a record to read,
 * its cover first, and, while there's room, with `richText`, the rich text
 * fields, for their videos' posters, then the covers of the records they
 * point at.
 */
export function expandable(
  fields: Field[],
  collections: Collection[] = [],
  { richText = false }: { richText?: boolean } = {}
): string[] {
  const cover = coverField(fields)
  const pointers = liveFields(fields).filter((f) => f.type === "relation" || f.type === "asset")
  const bodies = richText ? liveFields(fields).filter((f) => f.type === "rich_text") : []
  const chosen = [...(cover ? [cover, ...pointers.filter((f) => f.id !== cover.id)] : pointers), ...bodies].slice(
    0,
    MAX_EXPAND
  )
  let room = MAX_EXPAND - chosen.length
  return chosen.map((field) => {
    if (field.type !== "relation" || room === 0) return field.key
    const target = collections.find((c) => c.id === field.configuration.target_collection_id)
    const cover = coverField(target?.fields)
    if (!cover) return field.key
    room -= 1
    return `${field.key}.${cover.key}`
  })
}

function isAsset(value: unknown): value is Asset {
  return Boolean(value && typeof value === "object" && "filename" in value)
}

/**
 * What a relation or asset field's read embedded, each pictured where it
 * can be: an asset, or a related record by its cover.
 */
export function picturesOf(record: { expanded?: unknown }, field: Field): { id: string; asset?: Asset }[] {
  if (field.type !== "asset" && field.type !== "relation") return []
  const expanded = record.expanded as Record<string, unknown> | undefined
  const value = expanded?.[field.key]
  return (Array.isArray(value) ? value : [value]).flatMap((item) => {
    if (!item || typeof item !== "object" || !("id" in item)) return []
    const id = String(item.id)
    if (field.type === "asset") return [isAsset(item) ? { id, asset: item } : { id }]
    // A related record's read embeds only its cover.
    const nested = (item as { expanded?: Record<string, unknown> }).expanded
    const cover = Object.values(nested ?? {}).find(isAsset)
    return [cover ? { id, asset: cover } : { id }]
  })
}

/**
 * The names of what a record points at, from what its read expanded:
 * related records by title, assets by alt text or filename.
 */
export function namesOf(record: NoheadRecord, collections: Collection[]): Map<string, string> {
  const names = new Map<string, string>()
  for (const value of Object.values(record.expanded ?? {})) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (!item || typeof item !== "object" || !("id" in item)) continue
      if (isAsset(item)) {
        names.set(item.id, item.alt || item.filename)
      } else {
        const related = item as NoheadRecord
        const fields = collections.find((c) => c.id === related.collection_id)?.fields
        names.set(related.id, recordTitle(fields, related))
      }
    }
  }
  return names
}

export interface RecordPreview {
  markdown: string
  labels: FieldLabel[]
}

/**
 * A field beside a record: its value as text, a list's values, related
 * records and assets in `tags`, each in what fits one, with its picture
 * where it has one.
 */
export interface FieldLabel {
  title: string
  text: string
  /** Where a URL or email field's value opens. */
  link?: string
  tags?: Tag[]
}

/** A value in a tag, with its picture where it has one. */
interface Tag {
  name: string
  asset?: Asset
  /** Where it opens, for a URL or email field's. */
  link?: string
}

/**
 * Where a URL or email field's value opens: the address, which the field
 * holds to http and https, or a new mail.
 */
export function linkOf(field: Field, value: unknown): string | undefined {
  if (field.type !== "text" || typeof value !== "string") return undefined
  const { format } = field.configuration as { format?: string | null }
  if (format === "url" && /^https?:\/\//i.test(value)) return value
  if (format === "email" && value) return `mailto:${value}`
  return undefined
}

/**
 * Long text as it's written, which Nohead doesn't read as Markdown: its
 * marks escaped, and each line kept.
 */
function plainText(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, "\\$&").replace(/\n/g, "  \n")
}

/**
 * A code block fenced at the start of its line, or a video, which Nohead's
 * Markdown writes as an image on a line of its own. An indented fence starts
 * none: in Nohead's Markdown it's a list item's, and can be the one that ends
 * its code.
 */
const FENCED_OR_VIDEO =
  /^(?=~|`+[^`\n]*$)(([`~])\2{2,})[^]*?(?:^ {0,3}\1\2*[ \t]*$|(?![^]))|^!\[(.*)\]\((https:\/\/media\.nohead\.io\/[^)\s]+)\)$/gm

/**
 * Rich text to read in Raycast: a video plays where it can, else shows its
 * poster, over a link to play it with sound and controls, or, where
 * `embedded` has neither, is only a link. Only to read: written back, these
 * would take the video's place.
 */
function showVideos(markdown: string, embedded: unknown): string {
  const assets = Array.isArray(embedded) ? embedded.filter(isAsset) : []
  return markdown.replace(FENCED_OR_VIDEO, (block, _fence, _mark, alt?: string, url?: string) => {
    if (!url) return block
    const video = assets.find((asset) => asset.media_url === url)
    const shown = video && (playedUrl(video) ?? resizedUrl(video, 1600))
    const length = video?.duration_ms ? ` (${formatLength(video.duration_ms)})` : ""
    return shown ? `![${alt}](${shown})\n\n[Play video${length}](${url})` : `[${alt || "Video"}${length}](${url})`
  })
}

/** Fields read as a body rather than a line. */
const LONG = new Set(["rich_text", "long_text", "json"])

/** Characters a tag's name fits in the sidebar, a picture beside it. */
const TAG_LENGTH = 30

/** Text cut to `max` characters, its end marked, as Raycast's tags don't. */
function shorten(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

const NUMBERS = new Set(["integer", "decimal"])

/** Fields whose values are things of their own: related records, assets. */
const POINTERS = new Set(["relation", "asset"])

/**
 * A list's values, or the records and assets a field points at, as the
 * names of tags, each cut to fit, however many: one looks as it would
 * among others. Single values have none.
 */
function tagNames(field: Field, value: unknown): string[] | undefined {
  if (!field.multiple && !POINTERS.has(field.type)) return undefined
  const values = [value].flat().filter((item) => item !== null && item !== undefined && item !== "")
  return values.length > 0 ? values.map((item) => shorten(formatValue(item), TAG_LENGTH)) : undefined
}

/**
 * A record to read: its title, its rich text, long text and JSON in the
 * body, and every other field beside it in full, related records and
 * assets by name where `names` has them.
 */
export function recordPreview(
  fields: Field[],
  record: { id: string; data: RecordData; expanded?: unknown },
  names: Map<string, string> = new Map()
): RecordPreview {
  const title = recordTitle(fields, record)
  const body = [`# ${title}`]
  const labels: RecordPreview["labels"] = []
  // The heading names the record; its field repeats only when it's empty.
  const named = title === record.id ? undefined : titleField(fields)
  for (const field of liveFields(fields)) {
    if (field.id === named?.id) continue
    const value = record.data[field.key]
    const empty = value === null || value === undefined || value === ""
    if (LONG.has(field.type) && !empty) {
      const text =
        field.type === "json"
          ? `\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\``
          : field.type === "long_text"
            ? plainText(String(value))
            : showVideos(String(value), (record.expanded as Record<string, unknown> | undefined)?.[field.key])
      // Unnamed, as an article's parts: a rule between each and the last.
      body.push(body.length > 1 ? `---\n\n${text}` : text)
      continue
    }
    labels.push(fieldLabel(field, record, names))
  }
  return { markdown: body.join("\n\n"), labels }
}

/**
 * A field beside a record, its value cut to `max` characters: tags where
 * it has them, else a link where it opens, else text.
 */
export function fieldLabel(
  field: Field,
  record: { data: RecordData; expanded?: unknown },
  names: Map<string, string> = new Map(),
  max = Infinity
): FieldLabel {
  const value = record.data[field.key]
  const tags = fieldTags(field, record, names)
  const link = tags ? undefined : linkOf(field, value)
  return {
    title: field.name,
    text: formatValue(shownValue(field, value, names), max),
    ...(link ? { link } : {}),
    ...(tags ? { tags } : {}),
  }
}

/**
 * A field's value as it reads: dates and numbers written out, related
 * records and assets by name where `names` has them.
 */
function shownValue(field: Field, value: unknown, names: Map<string, string> = new Map()) {
  if (value === null || value === undefined || value === "") return value
  if (field.type === "date") {
    const { time_zone } = field.configuration as { time_zone?: string | null }
    const write = (item: unknown) => (typeof item === "string" ? dateValue(item, time_zone ?? undefined) : item)
    return Array.isArray(value) ? value.map(write) : write(value)
  }
  if (NUMBERS.has(field.type)) {
    const write = (item: unknown) => (typeof item === "number" ? numberValue(item) : item)
    return Array.isArray(value) ? value.map(write) : write(value)
  }
  if (!POINTERS.has(field.type)) return value
  return [value].flat().map((id) => (typeof id === "string" ? (names.get(id) ?? id) : id))
}

/** Tags a field shows, its picture loaded for each; the rest are counted. */
const MAX_TAGS = 12

/**
 * A field's tags, by `tagNames`, each pictured from what the record's read
 * embedded where it can be: the first twelve, and a last one counting the
 * rest.
 */
function fieldTags(
  field: Field,
  record: { data: RecordData; expanded?: unknown },
  names: Map<string, string> = new Map()
): Tag[] | undefined {
  const value = record.data[field.key]
  const tags = tagNames(field, shownValue(field, value, names))
  if (!tags) return undefined
  const pictured = picturesOf(record, field)
  // As tagNames lists them, without empty items.
  const ids = [value].flat().filter((item) => item !== null && item !== undefined && item !== "")
  const shown: Tag[] = tags.slice(0, MAX_TAGS).map((name, i) => {
    const asset = pictured.find((p) => p.id === ids[i])?.asset
    const link = linkOf(field, ids[i])
    return { name, ...(asset ? { asset } : {}), ...(link ? { link } : {}) }
  })
  const rest = tags.length - shown.length
  return rest > 0 ? [...shown, { name: `+${rest} more` }] : shown
}

/** A value as one line of text, for lists and details. */
function formatValue(value: unknown, max = Infinity): string {
  if (value === null || value === undefined || value === "") return "—"
  if (Array.isArray(value) && value.length === 0) return "—"
  if (typeof value === "boolean") return value ? "Yes" : "No"
  const text = Array.isArray(value)
    ? value.map((v) => formatValue(v, max)).join(", ")
    : typeof value === "string"
      ? value
      : JSON.stringify(value)
  const line = text.replace(/\s+/g, " ").trim()
  return line.length > max ? `${line.slice(0, max)}…` : line
}
