import type { Field, RecordData } from "@nohead/sdk"

/** What Raycast's form items hold: text, a checkbox, a date or a choice. */
export type FormValue = string | boolean | Date | null | string[]

/** A field's value as the API takes it, or why the typed text isn't one. */
export type Converted = { value: unknown } | { error: string }

const INTEGER = /^[+-]?\d+$/
const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/** Lists typed as text: text one per line, numbers and dates by commas. */
export const listSeparator = (field: Field) => (field.type === "text" ? "\n" : ",")

/**
 * Whether the form can edit a field's value: a list of text is typed one
 * per line, so it can't hold a value with a line break of its own.
 */
export function editable(field: Field, value: unknown): boolean {
  if (field.type !== "text" || !field.multiple || !Array.isArray(value)) return true
  return !value.some((item) => typeof item === "string" && item.includes("\n"))
}

/** Examples as Nohead's editor shows them, for each text format. */
const FORMAT_EXAMPLES = {
  slug: "hello-world",
  url: "https://example.com",
  email: "ada@example.com",
} as const

/** An example of one value: a text format's, or a number's range. */
function example(field: Field): string | undefined {
  if (field.type === "text") return field.configuration.format ? FORMAT_EXAMPLES[field.configuration.format] : undefined
  if (field.type === "date") return field.configuration.include_time ? "2026-12-05T09:00:00Z" : "2026-12-05"
  if (field.type !== "integer" && field.type !== "decimal") return
  const { min, max } = field.configuration
  if (min != null && max != null) return `${min} to ${max}`
  if (min != null) return `At least ${min}`
  if (max != null) return `At most ${max}`
  return field.type === "integer" ? "42" : "9.99"
}

/**
 * What an empty form item shows: an example of the value, how a list is
 * typed, what a picker searches, or, with nothing better, the field's name.
 * Choices, checkboxes and date pickers show none.
 */
export function placeholder(field: Field): string | undefined {
  if (field.type === "relation") return "Search records…"
  if (field.type === "asset") return "Search assets…"
  if (field.type === "rich_text") return "Markdown"
  if (field.type === "json") return "JSON"
  if (["enum", "boolean"].includes(field.type)) return
  const one = example(field)
  if (!field.multiple) return field.type === "date" ? undefined : (one ?? field.name)
  const lines = listSeparator(field) === "\n"
  if (!one) return lines ? "One per line" : "Separated by commas"
  return `${one}, ${lines ? "one per line" : "separated by commas"}`
}

const pad = (n: number) => String(n).padStart(2, "0")

/** A date-only value is the calendar day picked, wherever the person is. */
const dayOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

function dateOf(field: Field, value: string): Date {
  const day = DAY.exec(value)
  if (day && !(field.type === "date" && field.configuration.include_time))
    return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
  return new Date(value)
}

/** A record's value in the form item its field gets. */
export function toFormValue(field: Field, value: unknown): FormValue {
  switch (field.type) {
    case "boolean":
      return value === true
    case "json":
      return value === null || value === undefined ? "" : JSON.stringify(value, null, 2)
    case "enum":
    case "relation":
    case "asset":
      if (field.multiple) return Array.isArray(value) ? value.map(String) : []
      return typeof value === "string" ? value : ""
    case "date":
      if (!field.multiple) return typeof value === "string" ? dateOf(field, value) : null
  }
  if (field.multiple) return Array.isArray(value) ? value.join(field.type === "text" ? "\n" : ", ") : ""
  return value === null || value === undefined ? "" : String(value)
}

function number(field: Field, text: string): Converted {
  const whole = field.type === "integer"
  if (!(whole ? INTEGER : DECIMAL).test(text)) return { error: whole ? "Enter a whole number" : "Enter a number" }
  return { value: Number(text) }
}

function date(field: Field, input: Date | string): Converted {
  const withTime = field.type === "date" && field.configuration.include_time
  if (typeof input !== "string") return { value: withTime ? input.toISOString() : dayOf(input) }
  if (withTime ? Number.isNaN(Date.parse(input)) : !DAY.test(input))
    return {
      error: withTime ? "Enter dates and times as 2026-12-05T09:00:00Z" : "Enter dates as 2026-12-05",
    }
  // A time is sent as the instant read, in the form the API gives back.
  return { value: withTime ? new Date(input).toISOString() : input }
}

/** One typed value of a field that holds text, numbers or dates. */
function scalar(field: Field, text: string): Converted {
  if (field.type === "integer" || field.type === "decimal") return number(field, text)
  if (field.type === "date") return date(field, text)
  return { value: text }
}

/**
 * A form item's value as the API takes it: null when left empty, so the
 * API's own rules decide what a required field says.
 */
export function fromFormValue(field: Field, input: FormValue): Converted {
  if (field.type === "boolean") return { value: input === true }
  if (input === null || input === "") return { value: null }
  if (Array.isArray(input)) return { value: input.length ? input : null }
  if (input instanceof Date) return date(field, input)
  if (typeof input !== "string") return { value: null }
  if (field.type === "json") {
    try {
      return { value: JSON.parse(input) as unknown }
    } catch {
      return { error: "Enter valid JSON" }
    }
  }
  if (input.trim() === "") return { value: null }
  // Text keeps its spaces; numbers and dates are read without them.
  if (!field.multiple) return scalar(field, field.type === "text" ? input : input.trim())
  const values: unknown[] = []
  for (const part of input.split(listSeparator(field))) {
    const text = part.trim()
    if (!text) continue
    const converted = scalar(field, text)
    if ("error" in converted) return converted
    values.push(converted.value)
  }
  return { value: values.length ? values : null }
}

/** The data to write, or the message for each field that can't be. */
export type Written = { data: RecordData; errors?: undefined } | { errors: Record<string, string> }

/**
 * The form's values as record data: with `original` (an edit), only the
 * fields whose value changed, so fields left alone are never rewritten;
 * without (a new record), every field with a value, and booleans as shown.
 */
export function writtenData(
  fields: Field[],
  values: Record<string, FormValue>,
  original?: Record<string, FormValue>
): Written {
  const data: RecordData = {}
  const errors: Record<string, string> = {}
  for (const field of fields) {
    const converted = fromFormValue(field, values[field.key] ?? null)
    if ("error" in converted) {
      errors[field.key] = converted.error
      continue
    }
    if (original) {
      const before = fromFormValue(field, original[field.key] ?? null)
      if ("value" in before && same(before.value, converted.value)) continue
    } else if (converted.value === null) continue
    data[field.key] = converted.value
  }
  return Object.keys(errors).length ? { errors } : { data }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
