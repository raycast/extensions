import fs from 'fs/promises'
import { getPreferenceValues, open, Cache, Color, Application, LocalStorage, showToast, Toast } from '@raycast/api'
import { runAppleScript } from '@raycast/utils'

import { runCommand } from './commands'
import { GitHealth, Project, ProjectKind, ProjectList } from './project'
import { GIT_STATUS_ARGS, gitStatusEnvironment, parseGitStatus } from './git-status'
import { resolveUserPath, shouldResizeEditorWindow } from './platform'
import { discoverRepositories } from './scanner'
import { Directory } from './components/DirectoriesDropdown'

export { resolveUserPath } from './platform'

export type PrimaryAction = 'start-development' | 'open-in-editor' | 'open-in-terminal' | 'open-url' | 'open-git-remotes'

export const preferences = getPreferenceValues<ExtensionPreferences>()

const WINDOW_RESIZE_DELAY = 1200
const DEFAULT_MAX_SCANNING_LEVELS = 3
const RECENT_PROJECTS_LIMIT = 20
// Measured on 117 repositories: 4 parallel `git status` processes beat 8 (disk contention).
const GIT_HEALTH_CONCURRENCY = 4
// A stuck repository (e.g. on an unreachable network drive) must not block the others.
const GIT_STATUS_TIMEOUT = 30 * 1000
const GIT_STATUS_MAX_BUFFER = 16 * 1024 * 1024
const GIT_HEALTH_CACHE_KEY = 'gitHealth'
const GIT_HEALTH_CACHE_VERSION = 1
const LEGACY_PROJECTS_CACHE_KEYS = ['projects', 'primaryDirectories']
const FAVORITES_STORAGE_KEY = 'favorites'
const PROJECT_TAGS_STORAGE_KEY = 'projectTags'
const RECENT_PROJECTS_STORAGE_KEY = 'recentProjects'

export type ProjectTagsByPath = Record<string, string[]>
export type GitHealthByPath = Record<string, GitHealth | null>

type RecentProject = {
    fullPath: string
    lastOpenedAt: string
}

export type ProjectMetadata = {
    favorites: string[]
    recentProjects: RecentProject[]
    tagsByPath: ProjectTagsByPath
}

function isAbortError(error: unknown): boolean {
    return error instanceof Error && error.name === 'AbortError'
}

export function getNormalizedMaxScanningLevels(): number {
    return Number(preferences.maxScanningLevels) || DEFAULT_MAX_SCANNING_LEVELS
}

export const resizeEditorWindow = async (editorApp: Application): Promise<void> => {
    if (!shouldResizeEditorWindow(preferences.resizeEditorWindowAfterLaunch, editorApp)) {
        return
    }

    try {
        await runAppleScript('on run argv\n tell application (item 1 of argv) to activate\nend run', [editorApp.name])

        setTimeout(() => {
            open(`${process.env.RAYCAST_SCHEME ?? 'raycast'}://extensions/raycast/window-management/${preferences.windowResizeMode}`).catch(() => {
                // Silently fail if window management extension is not available
            })
        }, WINDOW_RESIZE_DELAY)
    } catch (error) {
        console.error('Failed to resize editor window:', error)
        // Don't show error to user as this is a nice-to-have feature
    }
}

async function directoryExists(dirPath: string): Promise<boolean> {
    try {
        const stat = await fs.stat(dirPath)
        return stat.isDirectory()
    } catch {
        return false
    }
}

/**
 * Finds the repositories in the projects folder and reads their configuration and remotes.
 * It throws on unexpected errors, so that the last known list is kept instead of being replaced by a partial one.
 */
export async function scanProjects(projectsPath: string, maxDepth: number): Promise<ProjectList> {
    const rootPath = resolveUserPath(projectsPath)

    if (!(await directoryExists(rootPath))) {
        await showToast({
            style: Toast.Style.Failure,
            title: 'Projects Folder Not Found',
            message: `Check the projects path in preferences: ${rootPath}`,
        })
        return []
    }

    const repositories = await discoverRepositories(rootPath, {
        maxDepth,
        includeWorktrees: isProjectKindEnabled('worktree'),
        includeSubmodules: isProjectKindEnabled('submodule'),
    })
    const projects = await Promise.all(
        repositories.map(async (repository) => {
            try {
                return await Project.fromRepository(repository)
            } catch (error) {
                console.error(`Failed to load repository ${repository.fullPath}:`, error)
                return null
            }
        }),
    )
    const loadedProjects = projects.filter((project): project is Project => project !== null)

    await migrateLegacyFavorites(loadedProjects)

    return loadedProjects
}

/**
 * Favorites used to be stored by project name; rewrite them as full paths once the projects are known.
 */
async function migrateLegacyFavorites(projects: ProjectList): Promise<void> {
    const favorites = await getFavoriteProjects()
    const favoriteSet = new Set(favorites)
    const legacyProjects = projects.filter((project) => favoriteSet.has(project.name) && !favoriteSet.has(project.fullPath))

    if (legacyProjects.length === 0) {
        return
    }

    const legacyNames = new Set(legacyProjects.map((project) => project.name))
    await setFavoriteProjects([...favorites.filter((favorite) => !legacyNames.has(favorite)), ...legacyProjects.map((project) => project.fullPath)])
}

export function isProjectKindEnabled(kind: ProjectKind | undefined): boolean {
    if (kind === 'worktree') return preferences.includeWorktrees !== false
    if (kind === 'submodule') return preferences.includeSubmodules !== false
    return true
}

export async function loadProjectMetadata(): Promise<ProjectMetadata> {
    const [favorites, recentProjects, tagsByPath] = await Promise.all([getFavoriteProjects(), getRecentProjects(), getProjectTagsByPath()])
    return { favorites, recentProjects, tagsByPath }
}

/**
 * Merges the user's favorites, recents and tags into the scanned projects.
 */
export function applyProjectMetadata(projects: ProjectList, metadata: ProjectMetadata | undefined): ProjectList {
    const favoriteSet = new Set(metadata?.favorites ?? [])
    const recentByPath = new Map((metadata?.recentProjects ?? []).map((project) => [project.fullPath, project.lastOpenedAt]))
    const tagsByPath = metadata?.tagsByPath ?? {}

    return projects.map(
        (project) =>
            new Project({
                ...project,
                isFavorite: favoriteSet.has(project.fullPath) || favoriteSet.has(project.name),
                lastOpenedAt: recentByPath.get(project.fullPath) || null,
                tags: tagsByPath[project.fullPath] || [],
            }),
    )
}

export async function fetchGitHealthForProjects(projectPaths: string[], onProjectGitHealth?: (fullPath: string, gitHealth: GitHealth | null) => void, signal?: AbortSignal): Promise<GitHealthByPath> {
    const healthByPath: GitHealthByPath = {}
    const queue = [...projectPaths]

    const workers = Array.from({ length: Math.min(GIT_HEALTH_CONCURRENCY, queue.length) }, async () => {
        while (queue.length > 0 && !signal?.aborted) {
            const projectPath = queue.shift()

            if (!projectPath) {
                return
            }

            const gitHealth = await getProjectGitHealth(projectPath, signal)

            if (signal?.aborted) {
                return
            }

            healthByPath[projectPath] = gitHealth
            onProjectGitHealth?.(projectPath, gitHealth)
        }
    })

    await Promise.all(workers)

    return healthByPath
}

async function getProjectGitHealth(projectPath: string, signal?: AbortSignal): Promise<GitHealth | null> {
    try {
        const { stdout } = await runCommand('git', GIT_STATUS_ARGS, {
            cwd: projectPath,
            env: gitStatusEnvironment,
            maxBuffer: GIT_STATUS_MAX_BUFFER,
            timeout: GIT_STATUS_TIMEOUT,
            signal,
        })

        return parseGitStatus(stdout)
    } catch (error) {
        if (signal?.aborted || isAbortError(error)) {
            throw error
        }

        console.error(`Failed to read git health for ${projectPath}:`, error)
        return null
    }
}

type GitHealthCachePayload = {
    version: number
    healthByPath: GitHealthByPath
}

const cache = new Cache()

export function loadCachedGitHealth(): GitHealthByPath {
    if (!preferences.enableProjectsCaching) {
        return {}
    }

    try {
        const payload = cache.get(GIT_HEALTH_CACHE_KEY)
        const parsed = payload ? (JSON.parse(payload) as GitHealthCachePayload) : null
        return parsed?.version === GIT_HEALTH_CACHE_VERSION && parsed.healthByPath ? parsed.healthByPath : {}
    } catch (error) {
        console.error('Failed to read cached git health:', error)
        return {}
    }
}

export function saveCachedGitHealth(healthByPath: GitHealthByPath): void {
    if (!preferences.enableProjectsCaching) {
        return
    }

    const payload: GitHealthCachePayload = { version: GIT_HEALTH_CACHE_VERSION, healthByPath }
    cache.set(GIT_HEALTH_CACHE_KEY, JSON.stringify(payload))
}

/**
 * Drops data left behind by the previous projects cache, which is now handled by `useCachedPromise`.
 */
export function removeLegacyProjectsCache(): void {
    for (const key of LEGACY_PROJECTS_CACHE_KEYS) {
        if (cache.has(key)) {
            cache.remove(key)
        }
    }
}

export function getPrimaryDirectories(projectList: ProjectList): Directory[] {
    const directoryMap = new Map<string, Directory>()

    for (const project of projectList) {
        const dirName = project.primaryDirectory.name
        if (!directoryMap.has(dirName)) {
            directoryMap.set(dirName, project.primaryDirectory)
        }
    }

    return Array.from(directoryMap.values()).sort((a, b) => a.name.localeCompare(b.name))
}

const assignedColors = new Map<string, Color>()

export function getColorForPrimaryDirectory(primaryDirectory: string): Color {
    // Check if we already have a cached color for this directory
    if (assignedColors.has(primaryDirectory)) {
        return assignedColors.get(primaryDirectory) as Color
    }

    const iconColors = [Color.Purple, Color.Blue, Color.Orange, Color.Yellow, Color.Green, Color.Red, Color.Magenta]

    // Use a deterministic hash-based approach for consistent color assignment
    let hash = 0
    for (let i = 0; i < primaryDirectory.length; i++) {
        const char = primaryDirectory.charCodeAt(i)
        hash = (hash << 5) - hash + char
        hash |= 0 // Convert to 32bit integer
    }

    // Ensure we get a positive index
    const colorIndex = Math.abs(hash) % iconColors.length
    const color = iconColors[colorIndex]

    // Cache the result for performance
    assignedColors.set(primaryDirectory, color)
    return color
}

export async function openUrl(url: string): Promise<void> {
    await open(url, url.startsWith('http') ? preferences.browserApp : undefined)
}

async function readJsonFromStorage<T>(key: string, fallback: T): Promise<unknown | T> {
    try {
        const value = await LocalStorage.getItem<string>(key)
        return value ? JSON.parse(value) : fallback
    } catch (error) {
        console.error(`Failed to read ${key} from storage:`, error)
        return fallback
    }
}

export async function getFavoriteProjects(): Promise<string[]> {
    const favorites = await readJsonFromStorage(FAVORITES_STORAGE_KEY, [])
    return Array.isArray(favorites) ? favorites.filter((favorite): favorite is string => typeof favorite === 'string') : []
}

export async function setFavoriteProjects(favorites: string[]): Promise<void> {
    const uniqueFavorites = [...new Set(favorites)]
    await LocalStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(uniqueFavorites))
}

export function normalizeProjectTags(tags: string[]): string[] {
    return [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))
}

export async function getProjectTagsByPath(): Promise<ProjectTagsByPath> {
    const projectTags = await readJsonFromStorage(PROJECT_TAGS_STORAGE_KEY, {})

    if (!projectTags || typeof projectTags !== 'object' || Array.isArray(projectTags)) {
        return {}
    }

    return Object.entries(projectTags).reduce<ProjectTagsByPath>((normalizedProjectTags, [projectPath, tags]) => {
        if (Array.isArray(tags)) {
            normalizedProjectTags[projectPath] = normalizeProjectTags(tags.filter((tag): tag is string => typeof tag === 'string'))
        }

        return normalizedProjectTags
    }, {})
}

export async function setProjectTagsByPath(projectTagsByPath: ProjectTagsByPath): Promise<void> {
    const normalizedProjectTags = Object.entries(projectTagsByPath).reduce<ProjectTagsByPath>((normalized, [projectPath, tags]) => {
        const normalizedTags = normalizeProjectTags(tags)

        if (normalizedTags.length > 0) {
            normalized[projectPath] = normalizedTags
        }

        return normalized
    }, {})

    await LocalStorage.setItem(PROJECT_TAGS_STORAGE_KEY, JSON.stringify(normalizedProjectTags))
}

export async function setProjectTags(project: Project, tags: string[]): Promise<void> {
    const projectTagsByPath = await getProjectTagsByPath()
    const normalizedTags = normalizeProjectTags(tags)

    if (normalizedTags.length > 0) {
        projectTagsByPath[project.fullPath] = normalizedTags
    } else {
        delete projectTagsByPath[project.fullPath]
    }

    await setProjectTagsByPath(projectTagsByPath)
}

export function getAllProjectTags(projects: ProjectList): string[] {
    return normalizeProjectTags(projects.flatMap((project) => project.tags || []))
}

export async function getRecentProjects(): Promise<RecentProject[]> {
    const recentProjects = await readJsonFromStorage(RECENT_PROJECTS_STORAGE_KEY, [])

    if (!Array.isArray(recentProjects)) {
        return []
    }

    return recentProjects.filter((project): project is RecentProject => typeof project?.fullPath === 'string' && typeof project?.lastOpenedAt === 'string')
}

export async function markProjectOpened(project: Project): Promise<void> {
    try {
        const recentProjects = await getRecentProjects()
        const nextRecentProjects = [{ fullPath: project.fullPath, lastOpenedAt: new Date().toISOString() }, ...recentProjects.filter((recentProject) => recentProject.fullPath !== project.fullPath)].slice(0, RECENT_PROJECTS_LIMIT)

        await LocalStorage.setItem(RECENT_PROJECTS_STORAGE_KEY, JSON.stringify(nextRecentProjects))
    } catch (error) {
        console.error('Failed to update recent projects:', error)
    }
}
