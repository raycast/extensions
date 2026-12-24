import fs from 'node:fs/promises'
import path from 'node:path'
import { getLinkedWorktreePaths, getSubmodulePaths, GitLayout, hasGitEntry, isPathInside, resolveGitLayout } from './git-layout'

const IGNORED_DIRECTORY_NAMES = new Set(['.cache', '.next', '.nuxt', '.output', '.turbo', '.vercel', 'bower_components', 'coverage', 'node_modules'])

export type ScanOptions = {
    maxDepth: number
    includeWorktrees: boolean
    includeSubmodules: boolean
}

export type DiscoveredRepository = {
    fullPath: string
    layout: GitLayout
    // The repository whose folder this one is grouped under: itself, or the repository that contains it.
    groupPath: string
}

/**
 * Finds the repositories in a folder.
 *
 * The walk stops at the first repository of each branch, so what lives inside a repository
 * is found through Git's own records: `.gitmodules` for submodules and `.git/worktrees` for worktrees.
 */
export async function discoverRepositories(rootPath: string, { maxDepth, includeWorktrees, includeSubmodules }: ScanOptions): Promise<DiscoveredRepository[]> {
    const repositories: DiscoveredRepository[] = []
    // A worktree can be reached both by walking the folders and from its main repository.
    const visitedPaths = new Set<string>()
    // Git records real paths: they have to be compared with the real root when it is behind a symlink.
    const realRootPath = await fs.realpath(rootPath)

    const addRepository = async (fullPath: string, container?: { path: string; groupPath: string; isSuperproject: boolean }): Promise<void> => {
        if (visitedPaths.has(fullPath)) {
            return
        }

        visitedPaths.add(fullPath)

        const detectedLayout = await resolveGitLayout(fullPath)
        const layout: GitLayout = container?.isSuperproject ? { ...detectedLayout, kind: 'submodule', parentPath: container.path } : detectedLayout

        if ((layout.kind === 'worktree' && !includeWorktrees) || (layout.kind === 'submodule' && !includeSubmodules)) {
            return
        }

        const groupPath = container && isPathInside(container.path, fullPath) ? container.groupPath : fullPath
        repositories.push({ fullPath, layout, groupPath })

        const [submodulePaths, worktreePaths] = await Promise.all([
            includeSubmodules ? getSubmodulePaths(fullPath) : [],
            // Worktrees share the records of their main repository, so it is enough to read them once.
            includeWorktrees && layout.kind !== 'worktree' ? getLinkedWorktreePaths(layout.commonDir) : [],
        ])

        await Promise.all([
            ...submodulePaths.map(async (submodulePath) => {
                // Submodules that were never initialized have no `.git` entry yet.
                if (await hasGitEntry(submodulePath)) {
                    await addRepository(submodulePath, { path: fullPath, groupPath, isSuperproject: true })
                }
            }),
            ...worktreePaths.map(async (worktreePath) => {
                // Only the projects folder is listed: skip worktrees kept elsewhere, and deleted ones not pruned yet.
                if (isPathInside(realRootPath, worktreePath) && (await hasGitEntry(worktreePath))) {
                    await addRepository(path.join(rootPath, path.relative(realRootPath, worktreePath)), { path: fullPath, groupPath, isSuperproject: false })
                }
            }),
        ])
    }

    const scanDirectory = async (dirPath: string, depth: number): Promise<void> => {
        let entries
        try {
            entries = await fs.readdir(dirPath, { withFileTypes: true })
        } catch (error) {
            console.error(`Failed to read directory ${dirPath}:`, error)
            return
        }

        await Promise.all(
            entries
                .filter((entry) => entry.isDirectory() && entry.name !== '.git' && !IGNORED_DIRECTORY_NAMES.has(entry.name))
                .map(async (entry) => {
                    const childPath = path.join(dirPath, entry.name)

                    if (await hasGitEntry(childPath)) {
                        await addRepository(childPath)
                    } else if (depth < maxDepth) {
                        await scanDirectory(childPath, depth + 1)
                    }
                }),
        )
    }

    await scanDirectory(rootPath, 0)

    return repositories.sort((a, b) => a.fullPath.localeCompare(b.fullPath))
}
