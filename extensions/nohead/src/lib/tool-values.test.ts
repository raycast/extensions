import { ValidationError, type Field } from "@nohead/sdk"
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { afterAll, describe, expect, it } from "vitest"
import {
  describeField,
  explain,
  localFile,
  nextSchedule,
  parseData,
  parseTime,
  shorten,
} from "./tool-values"

describe("parseData", () => {
  it.each<[string, string | undefined, object]>([
    [
      "an object",
      '{"title": "Hello", "tags": ["a"]}',
      { title: "Hello", tags: ["a"] },
    ],
    ["nothing, for no changes", undefined, {}],
    ["blank, for no changes", "  ", {}],
  ])("reads %s", (_, text, data) => {
    expect(parseData(text)).toEqual(data)
  })

  it.each([
    ["an array", "[1]"],
    ["null", "null"],
    ["a string", '"x"'],
    ["broken JSON", "{title:"],
  ])("refuses %s", (_, text) => {
    expect(() => parseData(text)).toThrow("JSON object keyed by field key")
  })
})

describe("shorten", () => {
  it.each<[string, unknown, number, string]>([
    ["no value", null, 20, "—"],
    ["a list of words", ["news", "timber"], 20, "news, timber"],
    ["an object", { a: 1 }, 20, '{"a":1}'],
    ["long text, cut", "abcdefghij", 5, "abcd…"],
  ])("%s", (_, value, length, text) => {
    expect(shorten(value, length)).toBe(text)
  })
})

describe("describeField", () => {
  it("gives the type's rules and leaves out the empty ones", () => {
    const field = {
      id: "fld_1",
      key: "status",
      name: "Status",
      type: "enum",
      multiple: false,
      required: true,
      position: 0,
      deleted_at: null,
      configuration: {
        options: ["draft", "done"],
        description: "Where it is.",
        min: null,
      },
    } as unknown as Field
    expect(describeField(field)).toEqual({
      key: "status",
      name: "Status",
      type: "enum",
      multiple: false,
      required: true,
      description: "Where it is.",
      options: ["draft", "done"],
    })
  })
})

describe("explain", () => {
  it("names each refused field, so the AI can correct it", () => {
    const error = new ValidationError(
      422,
      {
        error: {
          type: "validation_error",
          message: "Record validation failed",
          details: [
            { field: "title", code: "required", message: "can't be blank" },
          ],
        },
      },
      new Headers()
    )
    expect(explain(error).message).toContain("(title: can't be blank)")
  })
})

describe("parseTime", () => {
  // Read in the machine's time zone, as the person's.
  const nine = new Date(2026, 11, 8, 9, 0).toISOString()

  it.each<[string, string | undefined, string | null | undefined]>([
    ["a local time, in the person's time zone", "2026-12-08T09:00", nine],
    [
      "a time with an offset",
      "2026-12-08T09:00:00Z",
      "2026-12-08T09:00:00.000Z",
    ],
    ["none, to cancel it", "None", null],
    ["nothing, to keep it", undefined, undefined],
    ["blank, to keep it", " ", undefined],
  ])("%s", (_, text, expected) => {
    expect(parseTime(text, "publishAt")).toBe(expected)
  })

  it.each([
    ["words", "next Monday"],
    ["a date alone, which would be midnight in UTC", "2026-12-08"],
    ["a number JavaScript reads as a date", "12"],
  ])("refuses %s, naming the input", (_, text) => {
    expect(() => parseTime(text, "publishAt")).toThrow(/`publishAt`/)
  })
})

describe("nextSchedule", () => {
  const current = {
    publish_at: "2026-12-08T08:00:00.000Z",
    unpublish_at: "2026-12-20T17:00:00.000Z",
  }

  it.each([
    [
      "keeps the times not given",
      { unpublishAt: "2026-12-24T17:00:00Z" },
      { ...current, unpublish_at: "2026-12-24T17:00:00.000Z" },
    ],
    [
      "clears one given as none",
      { publishAt: "none" },
      { publish_at: null, unpublish_at: current.unpublish_at },
    ],
    [
      "clears both, to cancel it",
      { publishAt: "none", unpublishAt: "none" },
      { publish_at: null, unpublish_at: null },
    ],
  ])("%s", (_, times, expected) => {
    expect(nextSchedule(current, times)).toEqual(expected)
  })

  it("needs a time to change", () => {
    expect(() => nextSchedule(current, {})).toThrow(/`publishAt`/)
  })

  it("refuses a time to publish a published record", () => {
    expect(() =>
      nextSchedule(null, { publishAt: "2026-12-08T08:00:00Z" }, true)
    ).toThrow(/published already/)
  })

  it("unpublishes a published record, ignoring none for publishing", () => {
    expect(
      nextSchedule(
        null,
        { publishAt: "none", unpublishAt: "2026-12-20T17:00:00Z" },
        true
      )
    ).toEqual({ publish_at: null, unpublish_at: "2026-12-20T17:00:00.000Z" })
  })

  it("starts from no schedule", () => {
    expect(nextSchedule(null, { publishAt: "2026-12-08T08:00:00Z" })).toEqual({
      publish_at: "2026-12-08T08:00:00.000Z",
      unpublish_at: null,
    })
  })
})

describe("localFile", () => {
  // The test's own folder, with one file of 5 bytes.
  const folder = mkdtempSync(join(tmpdir(), "nohead-raycast-"))
  const file = join(folder, "studio photo.jpg")
  writeFileSync(file, "12345")
  // A visible link to a hidden file.
  writeFileSync(join(folder, ".env"), "SECRET=1")
  symlinkSync(join(folder, ".env"), join(folder, "notes.txt"))
  afterAll(() => rmSync(folder, { recursive: true, force: true }))

  it.each([
    ["an absolute path", file],
    ["a file URL", pathToFileURL(file).href],
    ["a path with spaces around it", ` ${file} `],
  ])("reads %s", (_, text) => {
    expect(localFile(text)).toEqual({
      path: file,
      name: "studio photo.jpg",
      size: 5,
    })
  })

  it("reads a path in the home folder", () => {
    // Refused as missing, but read from the home folder, not as relative.
    expect(() => localFile("~/nohead-raycast-missing.jpg")).toThrow(
      `no file at ${join(homedir(), "nohead-raycast-missing.jpg")}`
    )
  })

  it.each([
    ["a relative path", "studio photo.jpg", /absolute path/],
    ["a hidden file", join(folder, ".env"), /Hidden files/],
    [
      "a file in a hidden folder",
      join(homedir(), ".ssh", "id_ed25519"),
      /Hidden files/,
    ],
    ["a link to a hidden file", join(folder, "notes.txt"), /Hidden files/],
    [
      "a file in ~/Library",
      "~/Library/Keychains/login.keychain-db",
      /~\/Library/,
    ],
    ["~/Library in another case", "~/library/Cookies.binarycookies", /Hidden/],
    [
      "a file in ~/AppData, Windows' Library",
      "~/AppData/Roaming/Code/User/settings.json",
      /~\/AppData/,
    ],
    ["a missing file", join(folder, "gone.jpg"), /no file at/],
    ["a folder", folder, /no file at/],
  ])("refuses %s", (_, text, message) => {
    expect(() => localFile(text)).toThrow(message)
  })
})
