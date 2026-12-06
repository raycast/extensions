import type { Asset, Collection, Field, NoheadRecord } from "@nohead/sdk"
import { describe, expect, it } from "vitest"
import { dateValue, numberValue } from "./format"
import {
  expandable,
  linkOf,
  namesOf,
  picturesOf,
  recordPreview,
} from "./preview"

function field(
  key: string,
  type: Field["type"],
  multiple = false,
  configuration: object = {}
): Field {
  return {
    id: `fld_${key}`,
    key,
    name: key[0]!.toUpperCase() + key.slice(1),
    type,
    multiple,
    position: 0,
    deleted_at: null,
    configuration,
  } as unknown as Field
}

const words = (n: number) => Array.from({ length: n }, (_, i) => `tag ${i}`)

const fields = [
  field("title", "text"),
  field("body", "rich_text"),
  field("settings", "json"),
  field("author", "relation"),
  field("gallery", "asset", true),
  field("summary", "long_text"),
  field("featured", "boolean"),
  field("tags", "text", true),
]

const record = {
  id: "rec_1",
  data: {
    title: "Harbour",
    body: "The **old** harbour.",
    settings: { theme: "dark" },
    author: "rec_2",
    gallery: ["ast_1", "ast_2"],
    summary: null,
    tags: [],
    featured: true,
  },
}

describe("recordPreview", () => {
  const preview = recordPreview(
    fields,
    record,
    new Map([
      ["rec_2", "Helena"],
      ["ast_1", "Quay"],
    ])
  )

  it("puts the title, rich text and JSON in the body", () => {
    expect(preview.markdown).toBe(
      [
        "# Harbour",
        "The **old** harbour.",
        '---\n\n```json\n{\n  "theme": "dark"\n}\n```',
      ].join("\n\n")
    )
  })

  it("parts long fields by rules, unnamed", () => {
    const { markdown } = recordPreview(
      [
        field("title", "text"),
        field("summary", "long_text"),
        field("body", "rich_text"),
      ],
      { id: "rec_1", data: { title: "Harbour", summary: "Old", body: "New" } }
    )
    expect(markdown).toBe("# Harbour\n\nOld\n\n---\n\nNew")
  })

  it("shows long text as written, not as Markdown", () => {
    const { markdown } = recordPreview(
      [field("title", "text"), field("summary", "long_text")],
      {
        id: "rec_1",
        data: { title: "Harbour", summary: "#1 priority\n* not a list" },
      }
    )
    expect(markdown).toBe("# Harbour\n\n\\#1 priority  \n\\* not a list")
  })

  it("lists every other field beside it, by name where it can, but the title", () => {
    expect(preview.labels).toEqual([
      { title: "Author", text: "Helena", tags: [{ name: "Helena" }] },
      {
        title: "Gallery",
        text: "Quay, ast_2",
        tags: [{ name: "Quay" }, { name: "ast_2" }],
      },
      { title: "Summary", text: "—" },
      { title: "Featured", text: "Yes" },
      { title: "Tags", text: "—" },
    ])
  })

  it("shows a single value in full, untagged", () => {
    const long = "x".repeat(300)
    const { labels } = recordPreview(
      [field("title", "text"), field("place", "text")],
      { id: "rec_1", data: { title: "Harbour", place: long } }
    )
    expect(labels[0]).toEqual({ title: "Place", text: long })
  })

  it.each([
    ["one", ["workshops"], [{ name: "workshops" }]],
    [
      "several, each cut to what fits",
      ["workshops", "joinery in the old smelting works"],
      [{ name: "workshops" }, { name: "joinery in the old smelting w…" }],
    ],
    ["twelve, all", words(12), words(12).map((name) => ({ name }))],
    [
      "more, the first twelve and a count of the rest",
      words(14),
      [...words(12).map((name) => ({ name })), { name: "+2 more" }],
    ],
  ])("tags a list's values: %s", (_, tags, expected) => {
    const { labels } = recordPreview(fields, { id: "rec_1", data: { tags } })
    expect(labels.find((l) => l.title === "Tags")?.tags).toEqual(expected)
  })

  it.each([
    [
      "dates, in the field's time zone",
      field("due", "date", false, { time_zone: "Asia/Tokyo" }),
      "2026-12-17T16:00:00Z",
      dateValue("2026-12-17T16:00:00Z", "Asia/Tokyo"),
    ],
    ["integers", field("salary", "integer"), 95000, numberValue(95000)],
    ["decimals", field("price", "decimal"), 12500.5, numberValue(12500.5)],
  ])("writes %s out", (_, f, value, text) => {
    const { labels } = recordPreview([field("title", "text"), f], {
      id: "rec_1",
      data: { title: "Harbour", [f.key]: value },
    })
    expect(labels[0]?.text).toBe(text)
  })

  it("keeps an empty title field, as the heading is then the ID", () => {
    const { markdown, labels } = recordPreview(fields, {
      id: "rec_1",
      data: { title: "" },
    })
    expect(markdown).toBe("# rec_1")
    expect(labels[0]).toEqual({ title: "Title", text: "—" })
  })
})

it("namesOf names related records by title and assets by alt, else filename", () => {
  const people = { id: "col_people", fields: [field("name", "text")] }
  const read = {
    ...record,
    expanded: {
      author: {
        id: "rec_2",
        collection_id: "col_people",
        data: { name: "Ada" },
      },
      gallery: [
        { id: "ast_1", filename: "a.jpg", alt: "A harbour" },
        { id: "ast_2", filename: "b.jpg", alt: "" },
      ],
    },
  } as unknown as NoheadRecord
  expect(namesOf(read, [people as unknown as Collection])).toEqual(
    new Map([
      ["rec_2", "Ada"],
      ["ast_1", "A harbour"],
      ["ast_2", "b.jpg"],
    ])
  )
})

describe("pictures", () => {
  const quay = { id: "ast_1", filename: "quay.jpg", alt: "Quay" } as Asset
  const dock = { id: "ast_2", filename: "dock.jpg", alt: null } as Asset
  const people = {
    id: "col_people",
    fields: [field("name", "text"), field("portrait", "asset")],
  } as unknown as Collection
  const author = field("author", "relation", false, {
    target_collection_id: "col_people",
  })
  const authors = field("authors", "relation", true, {
    target_collection_id: "col_people",
  })
  const helena = { id: "rec_2", data: {}, expanded: { portrait: quay } }

  it.each([
    [
      "one asset",
      field("photo", "asset"),
      quay,
      [{ id: "ast_1", asset: quay }],
    ],
    [
      "a list of assets",
      field("gallery", "asset", true),
      [quay, dock],
      [
        { id: "ast_1", asset: quay },
        { id: "ast_2", asset: dock },
      ],
    ],
    [
      "a related record by its cover",
      author,
      helena,
      [{ id: "rec_2", asset: quay }],
    ],
    [
      "one without a cover by its ID only",
      author,
      { id: "rec_2", data: {} },
      [{ id: "rec_2" }],
    ],
    ["nothing it didn't embed", author, undefined, []],
  ])("picturesOf pictures %s", (_, f, embedded, pictures) => {
    expect(picturesOf({ expanded: { [f.key]: embedded } }, f)).toEqual(pictures)
  })

  // A read of the record that points at `authors`, embedding them.
  const read = (expanded: { authors: { id: string }[] }) => ({
    id: "rec_1",
    data: { title: "Harbour", authors: expanded.authors.map((a) => a.id) },
    expanded,
  })
  const names = new Map([
    ["rec_2", "Helena"],
    ["rec_3", "Leela"],
  ])
  it.each([
    [
      "one by a tag, as among others",
      { authors: [helena] },
      [{ name: "Helena", asset: quay }],
    ],
    [
      "several by tags, each with its picture",
      { authors: [helena, { id: "rec_3", data: {} }] },
      [{ name: "Helena", asset: quay }, { name: "Leela" }],
    ],
    [
      "several by tags when none has one",
      { authors: [{ id: "rec_2" }, { id: "rec_3" }] },
      [{ name: "Helena" }, { name: "Leela" }],
    ],
  ])("recordPreview pictures %s", (_, expanded, tags) => {
    const { labels } = recordPreview(
      [field("title", "text"), authors],
      read(expanded),
      names
    )
    // Only the tags: the text is the names, tested above.
    expect(labels[0]?.tags).toEqual(tags)
  })

  it.each([
    ["one", field("photo", "asset"), "ast_1", [{ name: "Quay", asset: quay }]],
    [
      "several, as before the count",
      field("photos", "asset", true),
      ["ast_1", "ast_2"],
      [
        { name: "Quay", asset: quay },
        { name: "dock.jpg", asset: dock },
      ],
    ],
  ])("recordPreview tags assets, %s", (_, f, value, tags) => {
    const { labels } = recordPreview(
      [field("title", "text"), f],
      {
        id: "rec_1",
        data: { title: "Harbour", [f.key]: value },
        expanded: { [f.key]: Array.isArray(value) ? [quay, dock] : quay },
      },
      new Map([
        ["ast_1", "Quay"],
        ["ast_2", "dock.jpg"],
      ])
    )
    expect(labels[0]?.tags).toEqual(tags)
  })

  const relations = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      field(`rel${i}`, "relation", false, {
        target_collection_id: "col_people",
      })
    )
  it.each([
    [
      "adds a related record's cover",
      [author, field("photo", "asset")],
      ["photo", "author.portrait"],
    ],
    [
      "its own cover first, even after five others",
      [...relations(5), field("photo", "asset")],
      ["photo", "rel0", "rel1", "rel2", "rel3"],
    ],
    [
      "only while there's room among the five",
      relations(4),
      ["rel0.portrait", "rel1", "rel2", "rel3"],
    ],
    [
      "none when five fields fill it",
      relations(5),
      ["rel0", "rel1", "rel2", "rel3", "rel4"],
    ],
    [
      "none for a collection without a cover",
      [field("tag", "relation", false, { target_collection_id: "col_tags" })],
      ["tag"],
    ],
  ])("expandable %s", (_, fields, keys) => {
    expect(expandable(fields, [people])).toEqual(keys)
  })
})

describe("links", () => {
  const website = field("website", "text", false, { format: "url" })
  const email = field("email", "text", false, { format: "email" })

  it.each([
    [
      "a URL to itself",
      website,
      "https://smallhours.example",
      "https://smallhours.example",
    ],
    ["only http and https", website, "javascript:alert(1)", undefined],
    [
      "an email to a new mail",
      email,
      "ada@smallhours.example",
      "mailto:ada@smallhours.example",
    ],
    ["no empty email", email, "", undefined],
    [
      "no text without a format",
      field("note", "text"),
      "https://smallhours.example",
      undefined,
    ],
  ])("linkOf opens %s", (_, f, value, link) => {
    expect(linkOf(f, value)).toBe(link)
  })

  it("recordPreview links a URL field's label", () => {
    const { labels } = recordPreview([field("title", "text"), website], {
      id: "rec_1",
      data: { title: "Small Hours", website: "https://smallhours.example" },
    })
    expect(labels[0]).toMatchObject({ link: "https://smallhours.example" })
  })

  it.each([
    [
      "each tag of a list of emails",
      ["a@x.example", "b@x.example"],
      [
        { name: "a@x.example", link: "mailto:a@x.example" },
        { name: "b@x.example", link: "mailto:b@x.example" },
      ],
    ],
    [
      "the right tag past an empty item",
      ["", "b@x.example"],
      [{ name: "b@x.example", link: "mailto:b@x.example" }],
    ],
  ])("recordPreview links %s", (_, value, tags) => {
    const emails = field("emails", "text", true, { format: "email" })
    const { labels } = recordPreview([field("title", "text"), emails], {
      id: "rec_1",
      data: { title: "Small Hours", emails: value },
    })
    expect(labels[0]?.link).toBeUndefined()
    expect(labels[0]?.tags).toEqual(tags)
  })
})
