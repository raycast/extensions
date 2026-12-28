import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Action, ActionPanel, Keyboard, List, Icon, openExtensionPreferences } from '@raycast/api'
import { useCachedPromise, useCachedState } from '@raycast/utils'
import { existsSync } from 'fs'

import { applyProjectMetadata, getAllProjectTags, getNormalizedMaxScanningLevels, getPrimaryDirectories, isProjectKindEnabled, loadProjectMetadata, preferences, removeLegacyProjectsCache, resolveUserPath, scanProjects } from './helpers'
import { DirectoriesDropdown, useDirectory } from './components/DirectoriesDropdown'
import ProjectListItem from './components/ProjectListItem'
import { getKindFilterOption, getProjectKind, KIND_FILTER_PREFIX, PROJECT_KINDS } from './components/ProjectKind'
import { isMissingUpstream, needsAttention } from './git-status'
import { useGitHealth } from './hooks/useGitHealth'
import { projectShortcut } from './platform'
import { GitHealth, groupByDirectory, Project, ProjectKind, ProjectList } from './project'
import { reuseEqualValues, useStableValue } from './stable'

const GIT_HEALTH_FILTERS = new Set(['needs-attention', 'dirty', 'ahead', 'behind', 'no-upstream'])
const GENERAL_FILTERS = new Set(['all', 'favorites', 'recent'])
const RECENT_SECTION_LIMIT = 8
const NO_PROJECTS: ProjectList = []
// A new array on every render would change the setter returned by `useCachedState`, and re-render every list item.
const NO_TAGS: string[] = []

type ProjectSection = {
    title: string
    projects: ProjectList
}

function byName(a: Project, b: Project): number {
    return a.name.localeCompare(b.name)
}

function byFavoriteThenName(a: Project, b: Project): number {
    return a.isFavorite === b.isFavorite ? byName(a, b) : a.isFavorite ? -1 : 1
}

function byLastOpened(a: Project, b: Project): number {
    return new Date(b.lastOpenedAt || 0).getTime() - new Date(a.lastOpenedAt || 0).getTime()
}

function matchesFilter(project: Project, filter: string, health: GitHealth | null | undefined): boolean {
    if (filter.startsWith(KIND_FILTER_PREFIX)) {
        return getProjectKind(project) === filter.slice(KIND_FILTER_PREFIX.length)
    }

    switch (filter) {
        case 'all':
            return true
        case 'favorites':
            return project.isFavorite
        case 'recent':
            return Boolean(project.lastOpenedAt)
        case 'needs-attention':
            return Boolean(health && needsAttention(health, getProjectKind(project)))
        case 'dirty':
            return Boolean(health?.isDirty)
        case 'ahead':
            return Boolean(health && health.ahead > 0)
        case 'behind':
            return Boolean(health && health.behind > 0)
        case 'no-upstream':
            return Boolean(health && isMissingUpstream(health, getProjectKind(project)))
        default:
            return project.primaryDirectory.name === filter
    }
}

function buildSections(projects: ProjectList, filter: string): ProjectSection[] {
    if (!preferences.enableProjectsGrouping) {
        const sorted = [...projects].sort(filter === 'recent' ? byLastOpened : byFavoriteThenName)
        return [{ title: '', projects: sorted }]
    }

    const grouped = groupByDirectory(projects)

    // A specific filter is selected: keep the folder groups, favorites first.
    if (filter !== 'all') {
        return Object.keys(grouped)
            .sort()
            .map((title) => ({ title, projects: [...grouped[title]].sort(byFavoriteThenName) }))
    }

    // "All": Recently Opened and Favorites on top, then one section per folder.
    const recentProjects =
        preferences.showRecentlyOpenedInList !== false
            ? projects
                  .filter((project) => project.lastOpenedAt)
                  .sort(byLastOpened)
                  .slice(0, RECENT_SECTION_LIMIT)
            : []
    const recentPaths = new Set(recentProjects.map((project) => project.fullPath))
    const favorites = projects.filter((project) => project.isFavorite && !recentPaths.has(project.fullPath)).sort(byName)
    const sections: ProjectSection[] = []

    if (recentProjects.length > 0) {
        sections.push({ title: 'Recently Opened', projects: recentProjects })
    }

    if (favorites.length > 0) {
        sections.push({ title: 'Favorites', projects: favorites })
    }

    for (const title of Object.keys(grouped).sort()) {
        const folderProjects = grouped[title].filter((project) => !project.isFavorite && !recentPaths.has(project.fullPath)).sort(byName)

        if (folderProjects.length > 0) {
            sections.push({ title, projects: folderProjects })
        }
    }

    return sections
}

function getEmptyViewTitle(filter: string, hasProjects: boolean, isHealthFilter: boolean, hasSelectedTags: boolean): string {
    if (!hasProjects) return `No repositories found in ${preferences.projectsPath}`
    if (isHealthFilter) return 'No repositories match this health filter'
    if (hasSelectedTags) return 'No repositories match the selected tags'
    if (filter === 'favorites') return 'No favorite repositories yet'
    if (filter === 'recent') return 'No recently opened repositories yet'
    if (filter.startsWith(KIND_FILTER_PREFIX)) return `No ${getKindFilterOption(filter.slice(KIND_FILTER_PREFIX.length) as ProjectKind).title.toLowerCase()} found`
    return 'No repositories match this filter'
}

function getEmptyViewDescription(hasProjects: boolean, isHealthFilter: boolean, selectedTags: string[]): string | undefined {
    if (!hasProjects) return 'Check your projects path in preferences or refresh after creating a repository.'
    if (isHealthFilter) return 'Try another health filter or refresh repositories.'
    if (selectedTags.length > 0) return `Selected tags: ${selectedTags.join(', ')}`
    return undefined
}

export default function Command() {
    const { directory } = useDirectory()
    const [selectedTags, setSelectedTags] = useCachedState<string[]>('selectedTags', NO_TAGS)
    const [hasScannedThisSession, setHasScannedThisSession] = useState(false)

    useEffect(removeLegacyProjectsCache, [])

    // The last scan is shown instantly from Raycast's cache, then the folder is re-scanned in the background.
    const {
        data: cachedScan,
        isLoading: isScanning,
        revalidate: revalidateProjects,
    } = useCachedPromise(scanProjects, [preferences.projectsPath, getNormalizedMaxScanningLevels()], {
        keepPreviousData: true,
        initialData: NO_PROJECTS,
        onData: () => setHasScannedThisSession(true),
        failureToastOptions: { title: 'Failed to Scan Repositories' },
    })
    // Favorites, recents and tags live in LocalStorage and reload without re-scanning the disk.
    const { data: metadata, revalidate: revalidateMetadata } = useCachedPromise(loadProjectMetadata, [], { keepPreviousData: true })

    const scannedProjects = preferences.enableProjectsCaching || hasScannedThisSession ? cachedScan : NO_PROJECTS
    const previousProjects = useRef<Record<string, Project>>({})
    const projects = useMemo(() => {
        // Filtering again covers a scan cached before a worktree/submodule preference was turned off.
        const enabledProjects = (scannedProjects ?? NO_PROJECTS).filter((project) => isProjectKindEnabled(project.kind))
        const nextProjects = Object.fromEntries(applyProjectMetadata(enabledProjects, metadata).map((project) => [project.fullPath, project]))
        previousProjects.current = reuseEqualValues(previousProjects.current, nextProjects)
        return Object.values(previousProjects.current)
    }, [scannedProjects, metadata])
    const projectPaths = useMemo(() => projects.map((project) => project.fullPath), [projects])

    const directories = useStableValue(useMemo(() => getPrimaryDirectories(projects), [projects]))
    const availableTags = useStableValue(useMemo(() => getAllProjectTags(projects), [projects]))
    const availableKinds = useStableValue(useMemo(() => PROJECT_KINDS.filter((kind) => projects.some((project) => getProjectKind(project) === kind)), [projects]))
    const filter = useMemo(() => {
        const isAvailable = projects.length === 0 || GENERAL_FILTERS.has(directory) || GIT_HEALTH_FILTERS.has(directory) || directories.some(({ name }) => name === directory) || (availableKinds.length > 1 && availableKinds.some((kind) => getKindFilterOption(kind).value === directory))
        // The remembered filter may no longer exist, e.g. "Worktrees" after excluding them in preferences.
        return directory && isAvailable ? directory : 'all'
    }, [directory, projects.length, directories, availableKinds])

    const isHealthFilter = GIT_HEALTH_FILTERS.has(filter)
    const showGitInfo = preferences.showGitInfoInList !== false
    const { healthByPath, isLoading: isLoadingGitHealth, refresh: refreshGitHealth } = useGitHealth(projectPaths, showGitInfo || isHealthFilter)

    // Health only matters to health filters: other filters don't regroup on every health update.
    const healthForFilter = isHealthFilter ? healthByPath : null
    const sections = useMemo(() => {
        const visibleProjects = projects.filter((project) => {
            if (selectedTags.length > 0 && !selectedTags.every((tag) => project.tags.includes(tag))) {
                return false
            }

            return matchesFilter(project, filter, healthForFilter?.[project.fullPath])
        })

        return visibleProjects.length > 0 ? buildSections(visibleProjects, filter) : []
    }, [projects, filter, selectedTags, healthForFilter])

    const refreshAll = useCallback(() => {
        revalidateProjects()
        revalidateMetadata()
        refreshGitHealth()
    }, [revalidateProjects, revalidateMetadata, refreshGitHealth])

    const resolvedProjectsPath = useMemo(() => resolveUserPath(preferences.projectsPath), [])
    const projectsPathExists = useMemo(() => existsSync(resolvedProjectsPath), [resolvedProjectsPath])

    const listActionItems = useMemo(
        () => (
            <React.Fragment>
                <Action
                    title="Refresh Repositories"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={refreshAll}
                />
                {selectedTags.length > 0 && (
                    <Action
                        title="Clear Tag Filter"
                        icon={Icon.XMarkCircle}
                        onAction={() => setSelectedTags([])}
                    />
                )}
                {projectsPathExists && (
                    <Action.ShowInFinder
                        title="Reveal Projects Folder"
                        path={resolvedProjectsPath}
                    />
                )}
                <Action
                    title="Open Extension Preferences"
                    icon={Icon.Gear}
                    shortcut={projectShortcut(',', ['shift'])}
                    onAction={openExtensionPreferences}
                />
            </React.Fragment>
        ),
        [refreshAll, selectedTags.length, setSelectedTags, projectsPathExists, resolvedProjectsPath],
    )

    const isFirstScan = isScanning && projects.length === 0
    const isLoading = isScanning || isLoadingGitHealth
    const hasSelectedTags = selectedTags.length > 0

    const renderItem = (project: Project) => (
        <ProjectListItem
            key={project.fullPath}
            project={project}
            gitHealth={healthByPath[project.fullPath]}
            showGitInfo={showGitInfo}
            availableTags={availableTags}
            onMetadataChange={revalidateMetadata}
            onProjectChange={revalidateProjects}
            listActions={listActionItems}
        />
    )

    return (
        <List
            isLoading={isLoading}
            searchBarPlaceholder="Search repositories, folders, tags or branches..."
            searchBarAccessory={
                directories.length > 0 ? (
                    <DirectoriesDropdown
                        filter={filter}
                        directories={directories}
                        availableTags={availableTags}
                        availableKinds={availableKinds}
                        selectedTags={selectedTags}
                        onSelectedTagsChange={setSelectedTags}
                    />
                ) : undefined
            }
            actions={<ActionPanel>{listActionItems}</ActionPanel>}
        >
            {sections.length === 0 && !isFirstScan && (
                <List.EmptyView
                    icon={Icon.MagnifyingGlass}
                    title={getEmptyViewTitle(filter, projects.length > 0, isHealthFilter, hasSelectedTags)}
                    description={getEmptyViewDescription(projects.length > 0, isHealthFilter, selectedTags)}
                    actions={<ActionPanel>{listActionItems}</ActionPanel>}
                />
            )}
            {sections.length === 0 && isFirstScan && (
                <List.EmptyView
                    icon={Icon.MagnifyingGlass}
                    title="Scanning repositories..."
                />
            )}
            {sections.map((section) =>
                section.title ? (
                    <List.Section
                        key={section.title}
                        title={section.title}
                        subtitle={section.projects.length.toString()}
                    >
                        {section.projects.map((project) => renderItem(project))}
                    </List.Section>
                ) : (
                    section.projects.map((project) => renderItem(project))
                ),
            )}
        </List>
    )
}
