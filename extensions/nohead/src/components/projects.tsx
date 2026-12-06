import { Action, ActionPanel, Icon, List } from "@raycast/api"
import { useCachedPromise, useCachedState } from "@raycast/utils"
import type { ReactNode } from "react"
import { rememberRoles } from "../lib/auth"
import { messageOf } from "../lib/data"
import {
  listOrganizations,
  listProjects,
  web,
  type Project,
} from "../lib/nohead"
import { byOrganization } from "../lib/projects"
import { projectUrl } from "../lib/urls"
import { Failure, Problem } from "./problem"
import { SignOutAction } from "./sign-out-action"

/** How a project shows wherever one is listed or picked. */
export const PROJECT_ICON = Icon.Desktop

/**
 * The projects the person chose when signing in, and their organizations:
 * to name the projects' sections, and know what the person's role allows.
 */
export function useProjects() {
  const { data, isLoading, error } = useCachedPromise(async () => {
    const [projects, organizations] = await Promise.all([
      listProjects(),
      // Without them, sections go unnamed, and the roles last remembered
      // still decide.
      listOrganizations().catch(() => undefined),
    ])
    if (organizations) rememberRoles(organizations)
    return { projects, organizations: organizations ?? [] }
  })
  return {
    projects: data?.projects ?? [],
    organizations: data?.organizations ?? [],
    isLoading,
    error,
  }
}

/**
 * In place of a command that works in one project: why there's none, the
 * projects failing to load or none chosen when signing in.
 */
export function NoProject(props: { error?: Error }) {
  return (
    <Problem
      icon={props.error ? Icon.Warning : Icon.Folder}
      title={props.error ? "Couldn’t load projects" : "No projects"}
      description={
        props.error
          ? messageOf(props.error)
          : "Sign out and sign in again to choose the projects Raycast may use."
      }
    />
  )
}

/** The project last opened, or picked to upload to, in any command. */
export function useLastProject() {
  return useCachedState<string | undefined>("last-project", undefined)
}

/**
 * A command's first screen: with one project, that project's own screen;
 * with several, the projects, each opening it.
 */
export function ProjectsOr(props: {
  /** What ↵ on a project does, such as "Show Project". */
  actionTitle: string
  /**
   * The project's screen; `root` when it's the command's first, which
   * Raycast titles with the command's name.
   */
  children: (project: Project, root: boolean) => ReactNode
}) {
  const { projects, organizations, isLoading, error } = useProjects()
  const [lastProjectId, setLastProjectId] = useLastProject()
  const [only] = projects
  if (!error && projects.length === 1 && only) return props.children(only, true)

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search projects"
      // Starts on the project last opened, so ↵ goes back to it.
      selectedItemId={lastProjectId}
    >
      {error ? (
        <Failure title="Couldn’t load projects" error={error} />
      ) : isLoading ? null : (
        <List.EmptyView
          icon={PROJECT_ICON}
          title="No projects"
          description="Sign out and sign in again to choose the projects Raycast may use."
          actions={
            <ActionPanel>
              <SignOutAction />
            </ActionPanel>
          }
        />
      )}
      {projects.length > 1 &&
        byOrganization(projects, organizations).map((section, index) => (
          <List.Section key={index} title={section.title}>
            {section.projects.map((project) => (
              <List.Item
                key={project.id}
                id={project.id}
                icon={PROJECT_ICON}
                title={project.name}
                actions={
                  <ActionPanel title={project.name}>
                    <Action.Push
                      title={props.actionTitle}
                      icon={Icon.ArrowRight}
                      target={props.children(project, false)}
                      onPush={() => setLastProjectId(project.id)}
                    />
                    <Action.OpenInBrowser
                      title="Open in Nohead"
                      url={projectUrl(web(), project.id)}
                    />
                    <SignOutAction />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ))}
    </List>
  )
}
