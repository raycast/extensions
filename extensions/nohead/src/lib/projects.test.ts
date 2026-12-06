import { describe, expect, it } from "vitest"
import { byOrganization } from "./projects"

function project(name: string, organization_id: string) {
  return { id: `prj_${name}`, name, organization_id }
}

const website = project("website", "org_nohead")
const portfolio = project("portfolio", "org_starters")
const jobs = project("jobs", "org_starters")
const organizations = [
  { id: "org_nohead", name: "Nohead" },
  { id: "org_starters", name: "Starters" },
]

describe("byOrganization", () => {
  it("puts each organization's projects under its name, in the projects' order", () => {
    expect(byOrganization([website, portfolio, jobs], organizations)).toEqual([
      { title: "Nohead", projects: [website] },
      { title: "Starters", projects: [portfolio, jobs] },
    ])
  })

  it.each([
    ["one organization", [portfolio, jobs], organizations],
    ["no projects", [], []],
  ])("keeps one unnamed section with %s", (_, projects, orgs) => {
    expect(byOrganization(projects, orgs)).toEqual([{ projects }])
  })

  it("leaves a section unnamed when its organization's name is missing", () => {
    expect(byOrganization([website, portfolio], [])).toEqual([
      { title: undefined, projects: [website] },
      { title: undefined, projects: [portfolio] },
    ])
  })
})
