import { projectShortcut } from '../platform'
import { Action, ActionPanel, Color, Detail, Icon, useNavigation } from '@raycast/api'
import { GIT_STATUS_ARGS, gitStatusEnvironment, parseGitStatus } from '../git-status'
import { Project } from '../project'
import { useExec } from '@raycast/utils'
import { OpenInEditor, OpenInTerminal } from './Open'
import OpenGitRemotes from './OpenGitRemotes'
import GitPullDetail from './GitPullDetail'

type GitStatusDetailProps = {
    project: Project
}

type FileChange = {
    path: string
    indexStatus: string
    worktreeStatus: string
}

function parseStatus(status: string | undefined): FileChange[] {
    return (
        status
            ?.split('\n')
            .filter(Boolean)
            .map((line) => ({
                indexStatus: line[0] || ' ',
                worktreeStatus: line[1] || ' ',
                path: line.slice(3),
            })) ?? []
    )
}

function statusLabel(status: string): string {
    switch (status) {
        case 'A':
            return 'Added'
        case 'M':
            return 'Modified'
        case 'D':
            return 'Deleted'
        case 'R':
            return 'Renamed'
        case 'C':
            return 'Copied'
        case 'U':
            return 'Unmerged'
        case '?':
            return 'Untracked'
        default:
            return 'Changed'
    }
}

function renderFileList(title: string, files: FileChange[], statusSelector: (file: FileChange) => string): string {
    if (files.length === 0) {
        return ''
    }

    const fileRows = files.map((file) => `- \`${file.path}\` ${statusLabel(statusSelector(file))}`).join('\n')

    return `
## ${title}

${fileRows}
`
}

export default function GitStatusDetail({ project }: GitStatusDetailProps) {
    const { push, pop } = useNavigation()
    const { isLoading, data: status } = useExec('git', ['status', '--porcelain'], { cwd: project.fullPath, env: gitStatusEnvironment })
    const { isLoading: isLoadingHealth, data: health } = useExec('git', GIT_STATUS_ARGS, {
        cwd: project.fullPath,
        env: gitStatusEnvironment,
        parseOutput: ({ stdout }) => parseGitStatus(stdout),
    })

    const changes = parseStatus(status)
    const stagedFiles = changes.filter((file) => file.indexStatus !== ' ' && file.indexStatus !== '?')
    const unstagedFiles = changes.filter((file) => file.worktreeStatus !== ' ' && file.indexStatus !== '?')
    const untrackedFiles = changes.filter((file) => file.indexStatus === '?' && file.worktreeStatus === '?')
    const conflictedFiles = changes.filter((file) => file.indexStatus === 'U' || file.worktreeStatus === 'U')

    const isClean = changes.length === 0
    const branch = health ? health.branch || 'Detached HEAD' : isLoadingHealth ? 'Checking...' : 'Unknown'
    const syncSummary = !health && isLoadingHealth ? 'Checking upstream...' : health?.upstream ? `${health.ahead} ahead, ${health.behind} behind ${health.upstream}` : 'No upstream branch'

    const markdown = `
# ${project.name}

## Overview

| Area | Status |
| --- | --- |
| Branch | ${health?.branch ? `\`${branch}\`` : branch} |
| Upstream | ${health?.upstream ? `\`${health.upstream}\`` : 'Not configured'} |
| Sync | ${syncSummary} |
| Working Tree | ${isClean ? 'Clean' : 'Has local changes'} |

## Change Summary

| Type | Count |
| --- | ---: |
| Staged | ${stagedFiles.length} |
| Unstaged | ${unstagedFiles.length} |
| Untracked | ${untrackedFiles.length} |
| Conflicts | ${conflictedFiles.length} |

${isClean ? '## Local Changes\n\nNo local changes. The working tree is clean.\n' : ''}
${renderFileList('Staged Changes', stagedFiles, (file) => file.indexStatus)}
${renderFileList('Unstaged Changes', unstagedFiles, (file) => file.worktreeStatus)}
${renderFileList('Untracked Files', untrackedFiles, () => '?')}
${renderFileList('Conflicts', conflictedFiles, () => 'U')}

## Raw Status

\`\`\`bash
${status ? status : 'No changes'}
\`\`\`
`

    return (
        <Detail
            isLoading={isLoading || isLoadingHealth}
            markdown={markdown}
            metadata={
                <Detail.Metadata>
                    <Detail.Metadata.Label
                        title="Branch"
                        text={branch}
                    />
                    <Detail.Metadata.TagList title="Working Tree">
                        <Detail.Metadata.TagList.Item
                            text={isClean ? 'Clean' : `${changes.length} changed`}
                            color={isClean ? Color.Green : Color.Orange}
                        />
                    </Detail.Metadata.TagList>
                    <Detail.Metadata.TagList title="Sync">
                        <Detail.Metadata.TagList.Item
                            text={health?.hasUpstream ? `${health.ahead} ahead` : 'No upstream'}
                            color={health && health.ahead > 0 ? Color.Green : Color.SecondaryText}
                        />
                        {health?.hasUpstream && (
                            <Detail.Metadata.TagList.Item
                                text={`${health.behind} behind`}
                                color={health.behind > 0 ? Color.Red : Color.SecondaryText}
                            />
                        )}
                    </Detail.Metadata.TagList>
                    <Detail.Metadata.Separator />
                    <Detail.Metadata.Label
                        title="Staged"
                        text={stagedFiles.length.toString()}
                    />
                    <Detail.Metadata.Label
                        title="Unstaged"
                        text={unstagedFiles.length.toString()}
                    />
                    <Detail.Metadata.Label
                        title="Untracked"
                        text={untrackedFiles.length.toString()}
                    />
                </Detail.Metadata>
            }
            actions={
                <ActionPanel>
                    <Action
                        title="Close"
                        icon={Icon.XMarkCircle}
                        onAction={() => pop()}
                    />
                    <OpenInEditor project={project} />
                    <OpenInTerminal project={project} />
                    <OpenGitRemotes project={project} />
                    <Action
                        title="Git Pull"
                        icon={Icon.Download}
                        shortcut={projectShortcut('g')}
                        onAction={() => push(<GitPullDetail project={project} />)}
                    />
                </ActionPanel>
            }
        />
    )
}
