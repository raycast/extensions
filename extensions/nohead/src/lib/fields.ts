import type { Field, RecordData } from "@nohead/sdk"

/** The collection's fields, without deleted ones, in its order. */
export function liveFields(fields: Field[]): Field[] {
  return fields
    .filter((f) => !f.deleted_at)
    .sort((a, b) => a.position - b.position)
}

/**
 * The field a record is pictured by, as in Nohead's own lists: its first
 * single asset field.
 */
export function coverField(fields: Field[] | undefined): Field | undefined {
  return liveFields(fields ?? []).find((f) => f.type === "asset" && !f.multiple)
}

/** The field a record is named by: its first single text field. */
export function titleField(fields: Field[] | undefined): Field | undefined {
  return liveFields(fields ?? []).find((f) => f.type === "text" && !f.multiple)
}

/** A human label for a record: its title field, or its ID. */
export function recordTitle(
  fields: Field[] | undefined,
  record: { id: string; data: RecordData }
): string {
  const field = titleField(fields)
  const value = field ? record.data[field.key] : undefined
  return typeof value === "string" && value.trim() ? value : record.id
}
