import { Grid, type LaunchProps } from "@raycast/api"
import { withAccessToken } from "@raycast/utils"
import { Assets } from "./components/assets"
import { ProjectsOr } from "./components/projects"
import { QuicklinkProject, type QuicklinkContext } from "./components/quicklink"
import { authorize } from "./lib/auth"

/**
 * A project's assets: the only one's, the one a quicklink names, or the
 * one you pick.
 */
function SearchAssets(
  props: LaunchProps<{ launchContext?: Partial<QuicklinkContext> }>
) {
  const { projectId } = props.launchContext ?? {}
  if (projectId)
    return (
      <QuicklinkProject projectId={projectId} loading={<Grid isLoading />}>
        {(project) => <Assets project={project} root />}
      </QuicklinkProject>
    )
  return (
    <ProjectsOr actionTitle="Show Assets">
      {(project, root) => <Assets project={project} root={root} />}
    </ProjectsOr>
  )
}

export default withAccessToken({ authorize })(SearchAssets)
