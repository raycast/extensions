import { Color, Icon, Image } from '@raycast/api'
import { Project, ProjectKind } from '../project'

type KindPresentation = {
    label: string
    parentLabel: string
    icon: Icon
    color: Color
}

const KIND_PRESENTATION: Record<Exclude<ProjectKind, 'repository'>, KindPresentation> = {
    worktree: { label: 'Worktree', parentLabel: 'Main Repository', icon: Icon.Tree, color: Color.Purple },
    submodule: { label: 'Submodule', parentLabel: 'Superproject', icon: Icon.Box, color: Color.Magenta },
}

export function getKindPresentation(project: Project): KindPresentation | null {
    const kind = getProjectKind(project)
    return kind === 'repository' ? null : KIND_PRESENTATION[kind]
}

export function getKindDescription(project: Project): string {
    const presentation = getKindPresentation(project)

    if (!presentation) {
        return 'Repository'
    }

    const parent = project.parentRepository
    return parent ? `${presentation.label} of ${parent.name} (${parent.displayPath})` : presentation.label
}

export function getProjectIcon(project: Project): Image.ImageLike {
    const presentation = getKindPresentation(project)
    return presentation ? { source: presentation.icon, tintColor: presentation.color } : Icon.Folder
}

export const KIND_FILTER_PREFIX = 'kind:'

const KIND_FILTER_OPTIONS: Record<ProjectKind, { title: string; icon: Image.ImageLike }> = {
    repository: { title: 'Repositories', icon: Icon.Folder },
    worktree: { title: 'Worktrees', icon: { source: KIND_PRESENTATION.worktree.icon, tintColor: KIND_PRESENTATION.worktree.color } },
    submodule: { title: 'Submodules', icon: { source: KIND_PRESENTATION.submodule.icon, tintColor: KIND_PRESENTATION.submodule.color } },
}

export const PROJECT_KINDS: ProjectKind[] = ['repository', 'worktree', 'submodule']

export function getProjectKind(project: Project): ProjectKind {
    // Projects cached by older versions have no `kind`.
    return project.kind ?? 'repository'
}

export function getKindFilterOption(kind: ProjectKind) {
    return { ...KIND_FILTER_OPTIONS[kind], value: `${KIND_FILTER_PREFIX}${kind}` }
}
