import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { gitConfigPath, submodulePaths } from '../src/repository.ts'

function git(cwd, ...args) {
    return execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

test('worktrees share the main config and submodules resolve their own relative gitdir', async (t) => {
    const root = await realpath(await mkdtemp(path.join(tmpdir(), 'repository-manager-')))
    t.after(() => rm(root, { recursive: true, force: true }))
    const main = path.join(root, 'main')
    const linked = path.join(root, 'linked copy')
    const parent = path.join(root, 'parent')
    git(root, 'init', main)
    git(main, 'commit', '--allow-empty', '-m', 'initial')
    git(main, 'worktree', 'add', '--detach', linked)
    git(root, 'init', parent)
    const relative = path.join('vendor', 'test module')
    git(parent, '-c', 'protocol.file.allow=always', 'submodule', 'add', main, 'vendor/test module')
    const config = path.join(main, '.git', 'config')
    assert.equal(await gitConfigPath(main, process.env), config)
    assert.equal(await gitConfigPath(linked, process.env), config)
    assert.deepEqual(await submodulePaths(parent, process.env), [relative])
    assert.equal(await gitConfigPath(path.join(parent, relative), process.env), path.join(parent, '.git', 'modules', relative, 'config'))

    const invalid = path.join(parent, 'invalid')
    await mkdir(invalid)
    for (const contents of ['invalid', 'gitdir: ../missing']) {
        await writeFile(path.join(invalid, '.git'), contents)
        assert.equal(await gitConfigPath(invalid, process.env), undefined)
    }
    await writeFile(path.join(parent, '.gitmodules'), '[submodule "outside"]\npath = ../main\n')
    assert.deepEqual(await submodulePaths(parent, process.env), [])
})
