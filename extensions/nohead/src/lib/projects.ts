import type { Organization, Project } from "./nohead"

/**
 * The projects in a section per organization, named, when they span more
 * than one; else one section with no name.
 */
export function byOrganization<P extends Pick<Project, "organization_id">>(
  projects: P[],
  organizations: Pick<Organization, "id" | "name">[]
): { title?: string; projects: P[] }[] {
  const ids = [...new Set(projects.map((p) => p.organization_id))]
  if (ids.length < 2) return [{ projects }]
  const names = new Map(organizations.map((o) => [o.id, o.name]))
  return ids.map((id) => ({
    title: names.get(id),
    projects: projects.filter((p) => p.organization_id === id),
  }))
}
