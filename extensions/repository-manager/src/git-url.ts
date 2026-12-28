import path from 'node:path'

/**
 * Remotes can also be folders on this computer or on a network share, which have no page to open in the browser.
 */
export function isLocalGitUrl(url: string): boolean {
    // The Windows check also covers POSIX absolute paths.
    return path.win32.isAbsolute(url) || /^(file:|~|\.{1,2}[\\/])/i.test(url)
}

export interface ParsedGitUrl {
    host: string | null
    repo: string | null
    protocol: string | null
    path: string | null
}

export function parseGitUrl(url: string): ParsedGitUrl {
    if (!url) {
        return { host: null, repo: null, protocol: null, path: null }
    }

    // Normalize malformed URLs first
    let normalizedUrl = url

    // Handle malformed URLs that mix protocols
    if (url.startsWith('http://git@') || url.startsWith('https://git@')) {
        normalizedUrl = url.replace(/^https?:\/\//, '')
    }

    try {
        // SSH format: git@github.com:owner/repo.git
        if (normalizedUrl.includes('@') && normalizedUrl.includes(':') && !normalizedUrl.includes('://')) {
            const sshMatch = normalizedUrl.match(/^(?:.*@)?([^:]+):(.+?)(?:\.git)?$/)
            if (sshMatch) {
                const [, host, path] = sshMatch
                const pathParts = path.split('/')
                const repo = pathParts.length >= 2 ? `${pathParts[0]}/${pathParts[1]}` : path

                return {
                    host,
                    repo: pathParts.length >= 2 ? pathParts[1] : path,
                    protocol: 'ssh',
                    path: repo,
                }
            }
        }

        // HTTPS format: https://github.com/owner/repo.git
        if (normalizedUrl.includes('://')) {
            try {
                const urlObj = new URL(normalizedUrl)
                const pathParts = urlObj.pathname
                    .replace(/^\/|\.git$/g, '')
                    .split('/')
                    .filter(Boolean)

                if (pathParts.length >= 2) {
                    return {
                        host: urlObj.hostname,
                        repo: pathParts[1],
                        protocol: urlObj.protocol.replace(':', ''),
                        path: pathParts.join('/'),
                    }
                }
            } catch (urlError) {
                console.warn(`Failed to parse HTTPS git URL: ${normalizedUrl}`, urlError)
            }
        }

        // Fallback: try to extract basic info with regex
        const fallbackMatch = normalizedUrl.match(/([^/]+)\/([^/]+?)(?:\.git)?$/)
        if (fallbackMatch) {
            const [, owner, repo] = fallbackMatch
            // Try to extract host from earlier in the URL
            const hostMatch = normalizedUrl.match(/(?:@|\/\/)([^/:]+)/)
            const host = hostMatch?.[1] ?? null

            return {
                host,
                repo,
                protocol: normalizedUrl.includes('://') ? 'https' : 'ssh',
                path: `${owner}/${repo}`,
            }
        }
    } catch (error) {
        console.warn(`Error parsing git URL "${normalizedUrl}":`, error)
    }

    return { host: null, repo: null, protocol: null, path: null }
}
