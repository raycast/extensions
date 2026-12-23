import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export async function gitConfigPath(directory: string, env: NodeJS.ProcessEnv): Promise<string | undefined> {
    const marker = path.join(directory, '.git')
    try {
        const stat = await fs.stat(marker)
        if (stat.isDirectory()) return path.join(marker, 'config')
        if (!stat.isFile()) return

        // Let Git validate the pointer and resolve the shared config for linked worktrees.
        // An explicit --git-dir prevents falling back to a parent repository.
        const { stdout } = await execFileAsync('git', ['--git-dir=.git', 'rev-parse', '--git-path', 'config'], { cwd: directory, env })
        return path.resolve(directory, stdout.trimEnd())
    } catch {
        return undefined
    }
}

export async function submodulePaths(directory: string, env: NodeJS.ProcessEnv): Promise<string[]> {
    try {
        if (!(await fs.lstat(path.join(directory, '.gitmodules'))).isFile()) return []
        const { stdout } = await execFileAsync('git', ['config', '--file', '.gitmodules', '--null', '--get-regexp', '^submodule\\..*\\.path$'], { cwd: directory, env })
        const root = await fs.realpath(directory)
        const paths = new Set<string>()
        for (const record of stdout.split('\0')) {
            if (!record) continue
            const value = record.slice(record.indexOf('\n') + 1)
            const candidate = path.resolve(root, value)
            if (!candidate.startsWith(root + path.sep) || (await fs.realpath(candidate).catch(() => null)) !== candidate) continue
            paths.add(path.relative(root, candidate))
        }
        return [...paths]
    } catch {
        return []
    }
}

// Only ask Git for worktrees when it has a registry. Avoid walking every checkout's contents.
export async function nestedWorktrees(directory: string, configPath: string, env: NodeJS.ProcessEnv): Promise<string[]> {
    try {
        await fs.access(path.join(path.dirname(configPath), 'worktrees'))
        const root = await fs.realpath(directory)
        const { stdout } = await execFileAsync('git', ['worktree', 'list', '--porcelain', '-z'], { cwd: directory, env })
        const paths: string[] = []
        for (const record of stdout.split('\0')) {
            if (!record.startsWith('worktree ')) continue
            const candidate = record.slice('worktree '.length)
            const relative = path.relative(root, candidate)
            if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) continue
            const resolved = await fs.realpath(candidate).catch(() => undefined)
            if (resolved && path.relative(resolved, candidate) === '') paths.push(relative)
        }
        return paths
    } catch {
        return []
    }
}
