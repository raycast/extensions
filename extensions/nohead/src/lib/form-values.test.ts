import type { Field } from "@nohead/sdk"
import { describe, expect, it } from "vitest"
import {
  editable,
  fromFormValue,
  placeholder,
  toFormValue,
  writtenData,
  type FormValue,
} from "./form-values"

function field(
  type: Field["type"],
  options: { multiple?: boolean; key?: string; configuration?: object } = {}
): Field {
  return {
    id: `fld_${options.key ?? type}`,
    key: options.key ?? type,
    name: type,
    type,
    multiple: options.multiple ?? false,
    required: false,
    position: 0,
    deleted_at: null,
    configuration: options.configuration ?? {},
  } as unknown as Field
}

const list = (type: Field["type"]) => field(type, { multiple: true })
const withTime = field("date", { configuration: { include_time: true } })

// Opening a record and saving it untouched must write nothing: each value
// comes back from its form item exactly as the API gave it.
describe("a value read into the form and back is unchanged", () => {
  it.each<[string, Field, unknown]>([
    ["text", field("text"), "Ada Lovelace"],
    ["text with spaces", field("text"), "  indented"],
    ["a list of text", list("text"), ["one", "two"]],
    ["long text", field("long_text"), "Line one\nLine two"],
    ["rich text", field("rich_text"), "# Title\n\n**Bold** text"],
    ["an integer", field("integer"), -42],
    ["a decimal", field("decimal"), 12.5],
    ["a list of integers", list("integer"), [1, 2, 3]],
    ["a date", field("date"), "2026-12-05"],
    ["a list of dates", list("date"), ["2026-12-05", "2027-01-01"]],
    ["a date and time", withTime, "2026-12-05T09:30:00.000Z"],
    ["a boolean", field("boolean"), true],
    ["an enum", field("enum"), "draft"],
    ["a list of enums", list("enum"), ["a", "b"]],
    ["a relation", field("relation"), "rec_1"],
    ["a list of assets", list("asset"), ["ast_1", "ast_2"]],
    ["JSON", field("json"), { a: [1, { b: null }] }],
    ["no value", field("text"), null],
    ["no list", list("relation"), null],
  ])("%s", (_, f, value) => {
    expect(fromFormValue(f, toFormValue(f, value))).toEqual({ value })
  })

  // In the tests' time zone, behind UTC, a day read as midnight UTC would
  // show and save as the day before.
  it("shows a date-only value as its own day", () => {
    const shown = toFormValue(field("date"), "2026-12-05") as Date
    expect([shown.getFullYear(), shown.getMonth(), shown.getDate()]).toEqual([
      2026, 11, 5,
    ])
  })
})

describe("what the person types becomes the API's value", () => {
  it.each<[string, Field, FormValue, unknown]>([
    ["blank text is no value", field("text"), "   ", null],
    ["a number keeps no spaces", field("decimal"), " 3.25 ", 3.25],
    ["a decimal in exponent form", field("decimal"), "1e3", 1000],
    ["a list skips blank lines", list("text"), "a\n\n b \n", ["a", "b"]],
    [
      "a time with an offset, as the instant",
      field("date", { multiple: true, configuration: { include_time: true } }),
      "2026-12-05T09:00:00+01:00",
      ["2026-12-05T08:00:00.000Z"],
    ],
    ["numbers split at commas", list("integer"), "1, 2,,3", [1, 2, 3]],
    ["no choice is no value", field("enum"), "", null],
    ["an empty list is no value", list("enum"), [], null],
    ["an unticked box is false", field("boolean"), false, false],
    [
      "a picked day, at local midnight",
      field("date"),
      new Date(2026, 11, 5),
      "2026-12-05",
    ],
  ])("%s", (_, f, input, value) => {
    expect(fromFormValue(f, input)).toEqual({ value })
  })

  it.each<[string, Field, FormValue, string]>([
    ["a whole number", field("integer"), "1.5", "Enter a whole number"],
    ["a number", field("decimal"), "12,5", "Enter a number"],
    ["a number in a list", list("integer"), "1, x", "Enter a whole number"],
    [
      "a date in a list",
      list("date"),
      "2026-12-05, soon",
      "Enter dates as 2026-12-05",
    ],
    ["JSON", field("json"), "{oops", "Enter valid JSON"],
  ])("refuses what isn't %s", (_, f, input, error) => {
    expect(fromFormValue(f, input)).toEqual({ error })
  })
})

// As Nohead's editor shows them: an example, how a list is typed, or what
// a picker searches.
describe("editable", () => {
  it.each<[string, Field, unknown, boolean]>([
    ["a list of text", list("text"), ["one", "two"], true],
    ["a list with a line break in a value", list("text"), ["a\nb"], false],
    ["text with a line break", field("text"), "a\nb", true],
    ["a list of enums", list("enum"), ["a", "b"], true],
    ["no list", list("text"), null, true],
  ])("%s: %s", (_, f, value, expected) => {
    expect(editable(f, value)).toBe(expected)
  })
})

describe("placeholder", () => {
  const slug = { configuration: { format: "slug" } }
  it.each<[string, Field, string | undefined]>([
    ["a slug", field("text", slug), "hello-world"],
    ["plain text", field("text"), undefined],
    ["an integer", field("integer"), "42"],
    [
      "a decimal with a range",
      field("decimal", { configuration: { min: 0, max: 5 } }),
      "0 to 5",
    ],
    [
      "an integer with a minimum",
      field("integer", { configuration: { min: 1 } }),
      "At least 1",
    ],
    [
      "a list of slugs",
      field("text", { ...slug, multiple: true }),
      "hello-world, one per line",
    ],
    ["a list of text", list("text"), "One per line"],
    ["a list of integers", list("integer"), "42, separated by commas"],
    ["a list of dates", list("date"), "2026-12-05, separated by commas"],
    ["a date, picked", field("date"), undefined],
    ["a relation", field("relation"), "Search records…"],
    ["rich text", field("rich_text"), undefined],
  ])("%s", (_, f, expected) => {
    expect(placeholder(f)).toBe(expected)
  })
})

describe("writtenData", () => {
  const fields = [
    field("text", { key: "title" }),
    field("rich_text", { key: "body" }),
    field("boolean", { key: "featured" }),
    field("integer", { key: "price" }),
  ]
  const original = {
    title: "Old",
    body: "Text with **bold**",
    featured: false,
    price: "10",
  }

  it("writes only the fields an edit changed, and null for one cleared", () => {
    expect(
      writtenData(fields, { ...original, title: "New", price: "" }, original)
    ).toEqual({ data: { title: "New", price: null } })
  })

  it("writes a new record's values, booleans as shown, and leaves out empty ones", () => {
    expect(
      writtenData(fields, {
        title: "Hello",
        body: "",
        featured: false,
        price: "",
      })
    ).toEqual({ data: { title: "Hello", featured: false } })
  })

  it("says what's wrong with each field instead of writing", () => {
    expect(
      writtenData(fields, { ...original, price: "ten" }, original)
    ).toEqual({ errors: { price: "Enter a whole number" } })
  })
})
