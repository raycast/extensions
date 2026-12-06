import type { Field } from "@nohead/sdk"
import { expect, it } from "vitest"
import { recordTitle } from "./fields"

let position = 0
function field(
  type: Field["type"],
  overrides: Partial<Field> & { configuration?: object } = {}
): Field {
  const { configuration, ...rest } = overrides
  position += 1
  return {
    id: `fld_${position}`,
    object: "field",
    collection_id: "col_1",
    name: `Field ${position}`,
    key: `field_${position}`,
    type,
    required: false,
    multiple: false,
    position,
    deleted_at: null,
    purge_after: null,
    aliases: [],
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    configuration: { description: null, ...configuration },
    ...rest,
  } as unknown as Field
}

it("recordTitle is the first single text field, else the ID", () => {
  const fields = [
    field("integer", { key: "n" }),
    field("text", { key: "name" }),
  ]
  expect(recordTitle(fields, { id: "rec_1", data: { name: "Ada" } })).toBe(
    "Ada"
  )
  expect(recordTitle(fields, { id: "rec_1", data: { name: " " } })).toBe(
    "rec_1"
  )
})
