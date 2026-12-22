import { may } from "../lib/auth"
import { reachable } from "../lib/tools"

/**
 * Lists the Nohead projects Raycast may use, with their organizations and
 * whether records can be changed and published, and assets uploaded, in each.
 * Other tools take a project's `id`.
 */
export default async function tool() {
  const { projects, organizations } = await reachable()
  const names = new Map(organizations.map((o) => [o.id, o.name]))
  return projects.map((project) => ({
    id: project.id,
    name: project.name,
    organization: names.get(project.organization_id),
    can_change_records: may("records:write", project),
    can_publish_records: may("records:publish", project),
    can_upload_assets: may("assets:write", project),
  }))
}
