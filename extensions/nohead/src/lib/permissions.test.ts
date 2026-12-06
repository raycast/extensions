import { describe, expect, it } from "vitest"
import { allows, permits, roleAllows, type Change } from "./permissions"

describe("allows", () => {
  it.each([
    ["records:read records:write", "records:write", true],
    ["records:read assets:read", "records:write", false],
    ["records:read records:write", "records:wr", false],
    [undefined, "assets:write", true],
  ])("%s allows %s: %s", (scopes, wanted, expected) => {
    expect(allows(scopes, wanted)).toBe(expected)
  })
})

describe("permits", () => {
  const editor = ["records:read", "records:write", "records:publish"]
  const viewer = ["records:read", "assets:read"]
  it.each<[string, Change, string | undefined, string[] | undefined, boolean]>([
    ["scope and role", "records:write", "records:write", editor, true],
    ["a role that only reads", "records:write", "records:write", viewer, false],
    ["scopes that only read", "records:write", "records:read", editor, false],
    [
      "publishing, by records:write",
      "records:publish",
      "records:write",
      editor,
      true,
    ],
    [
      "publishing, by the role",
      "records:publish",
      "records:write",
      viewer,
      false,
    ],
    [
      "no role known, by scope",
      "assets:write",
      "assets:write",
      undefined,
      true,
    ],
  ])("%s", (_, change, scopes, role, expected) => {
    expect(permits(change, scopes, role)).toBe(expected)
  })
})

describe("roleAllows", () => {
  it.each<[string, string[] | undefined, boolean]>([
    ["a role with it", ["records:read", "schema:write"], true],
    ["a role without it", ["records:read", "records:write"], false],
    ["no role known", undefined, true],
  ])("%s", (_, role, expected) => {
    expect(roleAllows(role, "schema:write")).toBe(expected)
  })
})
