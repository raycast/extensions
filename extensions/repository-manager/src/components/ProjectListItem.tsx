import { projectShortcut, revealProjectTitle } from '../platform'
import React, { useMemo, useCallback } from 'react'
import { Keyboard, Action, ActionPanel, Color, Icon, List, useNavigation } from '@raycast/api'
import { GitHealth, Project, ProjectKind } from '../project'
import StartDevelopment from './StartDevelopment'
import { OpenInEditor, OpenInTerminal, OpenUrl } from './Open'
import OpenGitRemotes from './OpenGitRemotes'
import ProjectDetail from './ProjectDetail'
import Git from './Git'
import Config from './Config'
import { Copy } from './Copy'
import ProjectScripts from './ProjectScripts'
import { PrimaryAction, preferences } from '../helpers'
import AddToFavorites from './AddToFavorites'
import GitStatisticsDetail from './GitStatisticsDetail'
import { ManageProjectTags } from './ProjectTags'
import { GenerateAIRepoBriefAction } from './AIRepoBrief'
import { isMissingUpstream } from '../git-status'
import { getKindDescription, getKindPresentation, getProjectIcon, getProjectKind } from './ProjectKind'

type ProjectListItemProps = {
    project: Project
    gitHealth: GitHealth | null | undefined
    showGitInfo: boolean
    availableTags: string[]
    onMetadataChange: () => void
    onProjectChange: () => void
    listActions?: React.JSX.Element
}

const DEFAULT_ACTION_ORDER: PrimaryAction[] = ['open-in-editor', 'start-development', 'open-in-terminal', 'open-url', 'open-git-remotes']
const ORDERED_ACTIONS: PrimaryAction[] = [preferences.primaryAction, ...DEFAULT_ACTION_ORDER.filter((action) => action !== preferences.primaryAction)]
const MAX_VISIBLE_TAGS = 3

type Accessory = List.Item.Accessory

function getTagAccessories(tags: string[]): Accessory[] {
    const visibleTags = tags.slice(0, MAX_VISIBLE_TAGS)
    const accessories: Accessory[] = visibleTags.map((tag) => ({ tag: { value: tag, color: Color.Blue }, tooltip: `Tag: ${tag}` }))

    if (tags.length > visibleTags.length) {
        accessories.push({
            tag: { value: `+${tags.length - visibleTags.length}`, color: Color.SecondaryText },
            tooltip: tags.slice(visibleTags.length).join(', '),
        })
    }

    return accessories
}

function getGitAccessories(health: GitHealth | null | undefined, lastOpenedAt: string | null, kind: ProjectKind): Accessory[] {
    const accessories: Accessory[] = []

    if (lastOpenedAt) {
        accessories.push({
            icon: { source: Icon.Clock, tintColor: Color.SecondaryText },
            tooltip: `Last opened ${new Date(lastOpenedAt).toLocaleString()}`,
        })
    }

    if (!health) {
        return accessories
    }

    if (health.isDirty) {
        const untracked = health.untrackedFiles === null ? 'untracked files present' : `${health.untrackedFiles} untracked`
        accessories.push({
            tag: { value: `${health.changedFiles} changed`, color: Color.Orange },
            tooltip: `${health.stagedFiles} staged, ${health.unstagedFiles} unstaged, ${untracked}`,
        })
    }

    if (health.ahead > 0) {
        accessories.push({
            tag: { value: `↑ ${health.ahead}`, color: Color.Green },
            tooltip: `Ahead of ${health.upstream || 'upstream'} by ${health.ahead} commits`,
        })
    }

    if (health.behind > 0) {
        accessories.push({
            tag: { value: `↓ ${health.behind}`, color: Color.Red },
            tooltip: `Behind ${health.upstream || 'upstream'} by ${health.behind} commits`,
        })
    }

    if (health.branch === null && kind !== 'submodule') {
        accessories.push({ tag: { value: 'Detached HEAD', color: Color.SecondaryText }, tooltip: 'No branch is checked out' })
    } else if (isMissingUpstream(health, kind)) {
        accessories.push({ tag: { value: 'No upstream', color: Color.SecondaryText }, tooltip: `Branch ${health.branch} has no upstream branch` })
    }

    return accessories
}

const ProjectListItem = React.memo(({ project, gitHealth, showGitInfo, availableTags, onMetadataChange, onProjectChange, listActions }: ProjectListItemProps) => {
    const { push } = useNavigation()

    const handleRepoStatistics = useCallback(() => {
        push(<GitStatisticsDetail project={project} />)
    }, [push, project])

    const accessories = useMemo<Accessory[]>(() => {
        const result: Accessory[] = []
        const kind = getKindPresentation(project)

        // Next to the title, so worktrees and submodules stand out from regular repositories.
        if (kind) {
            result.push({ tag: { value: kind.label, color: kind.color }, icon: { source: kind.icon, tintColor: kind.color }, tooltip: getKindDescription(project) })
        }

        if (project.isFavorite) {
            result.push({ icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: 'Favorite' })
        }

        result.push(...getTagAccessories(project.tags))

        if (showGitInfo) {
            result.push(...getGitAccessories(gitHealth, project.lastOpenedAt, getProjectKind(project)))
        }

        result.push({ text: project.displayPath, tooltip: project.fullPath })

        // Always shown: in long lists the section title is often scrolled out of view.
        result.push({
            tag: { value: project.primaryDirectory.name, color: project.primaryDirectory.color || Color.Orange },
            tooltip: 'Folder',
        })

        return result
    }, [project, gitHealth, showGitInfo])

    // Let the search bar match folder, tags, branch and kind (e.g. "worktree"), not only the repository name.
    const keywords = useMemo(() => {
        const kind = getKindPresentation(project)
        return [project.primaryDirectory.name, ...project.tags, gitHealth?.branch, kind?.label.toLowerCase(), kind ? project.parentRepository?.name : undefined].filter((keyword): keyword is string => Boolean(keyword))
    }, [project, gitHealth?.branch])
    const icon = useMemo(() => ({ value: getProjectIcon(project), tooltip: getKindDescription(project) }), [project])

    const primaryActions: Record<PrimaryAction, React.JSX.Element> = {
        'start-development': (
            <StartDevelopment
                project={project}
                key="start-development"
            />
        ),
        'open-in-editor': (
            <OpenInEditor
                project={project}
                key="open-in-editor"
            />
        ),
        'open-in-terminal': (
            <OpenInTerminal
                project={project}
                key="open-in-terminal"
            />
        ),
        'open-url': (
            <OpenUrl
                project={project}
                key="open-url"
            />
        ),
        'open-git-remotes': (
            <OpenGitRemotes
                project={project}
                key="open-git-remotes"
            />
        ),
    }

    return (
        <List.Item
            icon={icon}
            title={project.name}
            subtitle={project.description || ''}
            keywords={keywords}
            accessories={accessories}
            actions={
                <ActionPanel>
                    <ActionPanel.Section title="Open Project">{ORDERED_ACTIONS.map((action) => primaryActions[action])}</ActionPanel.Section>
                    <ActionPanel.Section title="Actions">
                        <Action.CopyToClipboard
                            title="Copy Path"
                            content={project.fullPath}
                            icon={Icon.Clipboard}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <AddToFavorites
                            project={project}
                            onFavoriteChange={onMetadataChange}
                        />
                        <ManageProjectTags
                            project={project}
                            availableTags={availableTags}
                            onTagsChange={onMetadataChange}
                        />
                        <Action
                            title="Repo Statistics"
                            icon={Icon.BarChart}
                            shortcut={projectShortcut('s')}
                            onAction={handleRepoStatistics}
                        />
                        <GenerateAIRepoBriefAction project={project} />
                        <ProjectScripts project={project} />
                        <Config
                            project={project}
                            onConfigChange={onProjectChange}
                        />
                        <Copy project={project} />
                        <Action.Push
                            title="Details"
                            icon={Icon.Info}
                            shortcut={projectShortcut('i')}
                            target={
                                <ProjectDetail
                                    project={project}
                                    onConfigChange={onProjectChange}
                                />
                            }
                        />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Extra Actions">
                        <Git project={project} />
                        <Action.ShowInFinder
                            title={revealProjectTitle}
                            path={project.fullPath}
                            shortcut={projectShortcut('f')}
                        />
                        <Action.OpenWith
                            title="Open with"
                            path={project.fullPath}
                            shortcut={projectShortcut('o', ['opt'])}
                        />
                    </ActionPanel.Section>
                    {listActions && <ActionPanel.Section title="Repository List">{listActions}</ActionPanel.Section>}
                </ActionPanel>
            }
        />
    )
})

ProjectListItem.displayName = 'ProjectListItem'

export default ProjectListItem
