import type { ProjectKind } from './git-layout'
import { commandEnvironment } from './platform'
import type { GitHealth } from './project'

// `--untracked-files=normal` collapses untracked directories into one entry,
// so the output stays small even without a .gitignore.
export const GIT_STATUS_ARGS = ['status', '--porcelain=v2', '--branch', '--untracked-files=normal']

// Git must never take optional locks (e.g. refreshing the index) while we only read status:
// it would compete with the user's editor or terminal for `index.lock`.
export const gitStatusEnvironment = { ...commandEnvironment, GIT_OPTIONAL_LOCKS: '0' }

/**
 * Whether a missing upstream is worth reporting. Submodules are normally checked out on a detached HEAD,
 * and so are many temporary worktrees: there is no branch to push, so nothing is missing.
 */
export function isMissingUpstream(health: GitHealth, kind: ProjectKind): boolean {
    return !health.hasUpstream && (health.branch !== null || kind === 'repository')
}

export function needsAttention(health: GitHealth, kind: ProjectKind): boolean {
    return health.isDirty || health.ahead > 0 || health.behind > 0 || isMissingUpstream(health, kind)
}

/**
 * Parses the output of `git status` with `GIT_STATUS_ARGS`.
 */
export function parseGitStatus(status: string): GitHealth {
    let branch: string | null = null
    let upstream: string | null = null
    let ahead = 0
    let behind = 0
    let trackedChanges = 0
    let stagedFiles = 0
    let unstagedFiles = 0
    let untrackedFiles = 0

    for (const line of status.split('\n')) {
        if (line.startsWith('# branch.head ')) {
            branch = line.slice('# branch.head '.length).trim() || null
        } else if (line.startsWith('# branch.upstream ')) {
            upstream = line.slice('# branch.upstream '.length).trim() || null
        } else if (line.startsWith('# branch.ab ')) {
            ahead = Number(line.match(/\+(\d+)/)?.[1]) || 0
            behind = Number(line.match(/-(\d+)/)?.[1]) || 0
        } else if (line.startsWith('? ')) {
            untrackedFiles++
        } else if (line.startsWith('1 ') || line.startsWith('2 ') || line.startsWith('u ')) {
            const statusCode = line.split(' ')[1] || '..'
            trackedChanges++
            if (statusCode[0] !== '.') stagedFiles++
            if (statusCode[1] !== '.') unstagedFiles++
        }
    }

    const changedFiles = trackedChanges + untrackedFiles

    return {
        branch: branch === '(detached)' ? null : branch,
        upstream,
        isDirty: changedFiles > 0,
        ahead,
        behind,
        changedFiles,
        stagedFiles,
        unstagedFiles,
        untrackedFiles,
        hasUpstream: Boolean(upstream),
    }
}
