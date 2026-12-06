import { Form } from "@raycast/api"
import { withAccessToken } from "@raycast/utils"
import { NoProject, useLastProject, useProjects } from "./components/projects"
import { UploadForm } from "./components/upload-form"
import { authorize } from "./lib/auth"

/**
 * The files selected in Finder, or a copied one, uploaded to a project:
 * the one last used, with a choice when there are several.
 */
function UploadAsset() {
  const { projects, isLoading, error } = useProjects()
  const [lastProjectId, setLastProjectId] = useLastProject()

  if (error) return <NoProject error={error} />
  const project = projects.find((p) => p.id === lastProjectId) ?? projects[0]
  if (!project) return isLoading ? <Form isLoading /> : <NoProject />
  return (
    <UploadForm
      root
      project={project}
      projects={projects}
      onProjectChange={setLastProjectId}
    />
  )
}

export default withAccessToken({ authorize })(UploadAsset)
