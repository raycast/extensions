import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchGitHealthForProjects, GitHealthByPath, loadCachedGitHealth, saveCachedGitHealth } from '../helpers'
import { reuseEqualValues } from '../stable'

// Batch per-repository results so the list re-renders a few times instead of once per repository.
const FLUSH_INTERVAL = 150

function isAbortError(error: unknown): boolean {
    return error instanceof Error && error.name === 'AbortError'
}

/**
 * Git health for a set of repositories.
 *
 * - Starts from the health cached by the previous run, so indicators and health filters work immediately.
 * - Refreshes in the background and never clears values while refreshing (no flicker).
 * - Restarts only when the set of repository paths changes or `refresh()` is called,
 *   not when favorites, tags or other metadata change.
 */
export function useGitHealth(projectPaths: string[], enabled: boolean) {
    const [healthByPath, setHealthByPath] = useState<GitHealthByPath>(loadCachedGitHealth)
    const [isLoading, setIsLoading] = useState(false)
    const [refreshToken, setRefreshToken] = useState(0)
    const pathsKey = projectPaths.join('\n')
    const pathsRef = useRef(projectPaths)
    pathsRef.current = projectPaths

    useEffect(() => {
        const paths = pathsRef.current

        if (!enabled || paths.length === 0) {
            setIsLoading(false)
            return
        }

        const abortController = new AbortController()
        let pending: GitHealthByPath = {}
        let flushTimer: ReturnType<typeof setTimeout> | null = null

        const flush = () => {
            flushTimer = null
            const updates = pending
            pending = {}

            if (Object.keys(updates).length > 0) {
                setHealthByPath((current) => reuseEqualValues(current, { ...current, ...updates }))
            }
        }

        setIsLoading(true)

        fetchGitHealthForProjects(
            paths,
            (fullPath, gitHealth) => {
                pending[fullPath] = gitHealth
                flushTimer ??= setTimeout(flush, FLUSH_INTERVAL)
            },
            abortController.signal,
        )
            .then((nextHealthByPath) => {
                if (abortController.signal.aborted) {
                    return
                }

                if (flushTimer) {
                    clearTimeout(flushTimer)
                    flushTimer = null
                }

                pending = {}
                // Replacing (instead of merging) also prunes repositories that no longer exist.
                setHealthByPath((current) => reuseEqualValues(current, nextHealthByPath))
                saveCachedGitHealth(nextHealthByPath)
            })
            .catch((error) => {
                if (!abortController.signal.aborted && !isAbortError(error)) {
                    console.error('Failed to fetch Git health:', error)
                }
            })
            .finally(() => {
                if (!abortController.signal.aborted) {
                    setIsLoading(false)
                }
            })

        return () => {
            abortController.abort()
            if (flushTimer) {
                clearTimeout(flushTimer)
            }
        }
    }, [pathsKey, enabled, refreshToken])

    const refresh = useCallback(() => setRefreshToken((token) => token + 1), [])

    return { healthByPath, isLoading, refresh }
}
