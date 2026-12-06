import type { Asset } from "@nohead/sdk"
import { describe, expect, it } from "vitest"
import {
  accepts,
  assetMarkdown,
  formatBytes,
  previewMarkdown,
  resizedUrl,
  resizeWidths,
  thumbnailUrl,
} from "./assets"

function asset(overrides: Partial<Asset>): Asset {
  return {
    id: "ast_1",
    object: "asset",
    project_id: "prj_1",
    filename: "harbour.jpg",
    alt: null,
    content_type: "image/jpeg",
    byte_size: 1000,
    width: 1000,
    height: 600,
    status: "ready",
    deleted_at: null,
    purge_after: null,
    image_url: null,
    preview_url: null,
    file_url: null,
    media_url: null,
    ...overrides,
  } as Asset
}

const image = asset({
  image_url: "https://images.nohead.io/_/plain/x/harbour.jpg",
  alt: "The [old] harbour",
})
const pdf = asset({
  filename: "menu.pdf",
  content_type: "application/pdf",
  width: null,
  file_url: "https://files.nohead.io/x/menu.pdf",
})

describe("assetMarkdown", () => {
  it.each([
    [
      image,
      "![The old harbour](https://images.nohead.io/_/plain/x/harbour.jpg)",
    ],
    [pdf, "[menu.pdf](https://files.nohead.io/x/menu.pdf)"],
    [asset({}), null],
  ])("%#", (a, markdown) => {
    expect(assetMarkdown(a)).toBe(markdown)
  })
})

describe("previewMarkdown", () => {
  it("shows an image resized, never past its own width", () => {
    expect(previewMarkdown(image)).toMatch(
      /^!\[The old harbour\]\(https:\/\/images\.nohead\.io\/.*1000.*\)$/
    )
  })

  it.each([
    [
      asset({ ...pdf, preview_url: "https://images.nohead.io/_/p/menu.jpg" }),
      "![menu.pdf](https://images.nohead.io/_/p/menu.jpg)",
    ],
    [pdf, "# menu.pdf"],
  ])("%#", (a, markdown) => {
    expect(previewMarkdown(a)).toBe(markdown)
  })
})

it("resizedUrl never asks for more than the image's width, and none for a file", () => {
  expect(resizedUrl(image, 400)).toContain("400")
  expect(resizedUrl(image, 1600)).toContain("1000")
  expect(resizedUrl(image, 1600)).not.toContain("1600")
  expect(resizedUrl(pdf, 400)).toBeNull()
})

it.each([
  [
    "all for a wide image",
    asset({ image_url: "x", width: 3000 }),
    [400, 800, 1200, 1600],
  ],
  ["up to a narrow image's own width", image, [400, 800, 1000]],
  [
    "all when the width is unknown",
    asset({ image_url: "x", width: null }),
    [400, 800, 1200, 1600],
  ],
  ["none for a file", pdf, []],
])("resizeWidths offers %s", (_, a, widths) => {
  expect(resizeWidths(a)).toEqual(widths)
})

it.each([
  [
    "a square of an image",
    image,
    "https://images.nohead.io/_/rs:fill:64:64/g:sm/plain/x/harbour.jpg@webp",
  ],
  [
    "the preview of another file",
    asset({ ...pdf, preview_url: "https://images.nohead.io/_/p/menu.jpg" }),
    "https://images.nohead.io/_/p/menu.jpg",
  ],
  ["nothing without one", pdf, null],
])("thumbnailUrl is %s", (_, a, url) => {
  expect(thumbnailUrl(a)).toBe(url)
})

it.each([
  [512, "512 B"],
  [2048, "2.0 KB"],
  [15 * 1024 * 1024, "15 MB"],
])("formatBytes(%i) is %s", (bytes, text) => {
  expect(formatBytes(bytes)).toBe(text)
})

describe("accepts", () => {
  it.each<[string[] | undefined, string, boolean]>([
    [undefined, "application/pdf", true],
    [[], "application/pdf", true],
    [["image/*"], "image/png", true],
    [["image/*"], "video/mp4", false],
    [["image/*"], "images/png", false],
    [["application/pdf"], "application/pdf", true],
    [["application/pdf"], "application/pdfx", false],
    [["image/png", "video/*"], "video/webm", true],
  ])("%j takes %s: %s", (types, contentType, expected) => {
    expect(accepts(types, contentType)).toBe(expected)
  })
})
