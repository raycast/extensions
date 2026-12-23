import fs from 'node:fs/promises'
import path from 'node:path'

/**
 * - `repository`: a regular clone
 * - `worktree`: a linked working tree created with `git worktree add`
 * - `submodule`: a repository checked out inside another one through `.gitmodules`
 */
export type ProjectKind = 'repository' | 'worktree' | 'submodule'

export type GitLayout = {
    kind: ProjectKind
    // Folder with the config, branches and linked worktrees, shared by all the worktrees of a repository.
    commonDir: string
    // Main repository of a worktree, or superproject of a submodule.
    parentPath: string | null
}

export async function readFileIfExists(filePath: string): Promise<string | null> {
    try {
        return await fs.readFile(filePath, 'utf8')
    } catch {
        return null
    }
}

export async function hasGitEntry(dirPath: string): Promise<boolean> {
    try {
        // `.git` is a directory for regular clones and a file pointing to it for worktrees and submodules.
        const dotGitPath = path.join(dirPath, '.git')
        return (await fs.stat(dotGitPath)).isDirectory() || /^gitdir:/m.test(await fs.readFile(dotGitPath, 'utf8'))
    } catch {
        return false
    }
}

export function isPathInside(parentPath: string, childPath: string): boolean {
    const relative = path.relative(parentPath, childPath)
    return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
}

/**
 * Finds the working tree a common dir belongs to, so users see a folder they know instead of Git internals.
 */
async function getMainRepositoryPath(commonDir: string): Promise<string> {
    // `.bare` is the usual name for a bare clone kept next to its worktrees.
    if (['.git', '.bare'].includes(path.basename(commonDir))) {
        return path.dirname(commonDir)
    }

    // The git dir of a submodule records its working tree in `core.worktree`.
    const worktree = (await readFileIfExists(path.join(commonDir, 'config')))?.match(/^\s*worktree\s*=\s*"?(.+?)"?\s*$/m)
    return worktree ? path.resolve(commonDir, worktree[1]) : commonDir
}

/**
 * Works out what kind of checkout a folder is from its `.git` entry:
 * - a directory: a regular repository
 * - a file pointing to `<main>/.git/worktrees/<name>`: a linked worktree, even if the main repository was moved or deleted
 * - a file pointing to `<superproject>/.git/modules/<name>`: a submodule
 * - a file pointing anywhere else (`git clone --separate-git-dir`): a regular repository
 */
export async function resolveGitLayout(repositoryPath: string): Promise<GitLayout> {
    const dotGitPath = path.join(repositoryPath, '.git')
    // Reading a directory fails, so this only matches when `.git` is a file.
    const gitDirMatch = (await readFileIfExists(dotGitPath))?.match(/^gitdir:\s*(.+?)\s*$/m)

    if (!gitDirMatch) {
        return { kind: 'repository', commonDir: dotGitPath, parentPath: null }
    }

    const gitDir = path.resolve(repositoryPath, gitDirMatch[1])
    const commonDirContent = await readFileIfExists(path.join(gitDir, 'commondir'))

    if (commonDirContent !== null) {
        const commonDir = path.resolve(gitDir, commonDirContent.trim())
        return { kind: 'worktree', commonDir, parentPath: await getMainRepositoryPath(commonDir) }
    }

    // Git writes these paths with forward slashes on every platform; `path.resolve` made them native.
    const portableGitDir = gitDir.split(path.sep).join('/')
    const submodule = portableGitDir.match(/^(.*?)\/\.git\/modules\/./)

    if (submodule) {
        return { kind: 'submodule', commonDir: gitDir, parentPath: path.normalize(submodule[1]) }
    }

    // A submodule checked out inside a worktree, or inside a worktree of a bare repository.
    if (/\/worktrees\/[^/]+\/modules\/./.test(portableGitDir)) {
        return { kind: 'submodule', commonDir: gitDir, parentPath: null }
    }

    if (/\/worktrees\/[^/]+$/.test(portableGitDir)) {
        const commonDir = path.dirname(path.dirname(gitDir))
        return { kind: 'worktree', commonDir, parentPath: await getMainRepositoryPath(commonDir) }
    }

    return { kind: 'repository', commonDir: gitDir, parentPath: null }
}

/**
 * Absolute paths of the submodules declared in a repository's `.gitmodules`.
 */
export async function getSubmodulePaths(repositoryPath: string): Promise<string[]> {
    const gitModules = await readFileIfExists(path.join(repositoryPath, '.gitmodules'))

    if (!gitModules) {
        return []
    }

    return [...gitModules.matchAll(/^\s*path\s*=\s*(.+?)\s*$/gm)].map((match) => path.resolve(repositoryPath, match[1].replace(/^"(.*)"$/, '$1'))).filter((submodulePath) => isPathInside(repositoryPath, submodulePath))
}

/**
 * Absolute paths of the worktrees registered in a repository, wherever they are on disk.
 */
export async function getLinkedWorktreePaths(commonDir: string): Promise<string[]> {
    const worktreesDir = path.join(commonDir, 'worktrees')
    let names: string[]

    try {
        names = await fs.readdir(worktreesDir)
    } catch {
        return []
    }

    const worktreePaths = await Promise.all(
        names.map(async (name) => {
            const adminDir = path.join(worktreesDir, name)
            // Contains the path of the worktree's `.git` file, relative to the admin dir with `worktree.useRelativePaths`.
            const gitFile = (await readFileIfExists(path.join(adminDir, 'gitdir')))?.trim()
            return gitFile ? path.dirname(path.resolve(adminDir, gitFile)) : null
        }),
    )

    return worktreePaths.filter((worktreePath): worktreePath is string => worktreePath !== null)
}
