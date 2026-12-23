import { useRef } from 'react'

function isEqual(a: unknown, b: unknown): boolean {
    return a === b || JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Returns `next` with the values of `previous` that did not change, or `previous` itself if nothing did.
 * Freshly loaded data keeps its identity this way, so memoized list items re-render only when their own data changes.
 */
export function reuseEqualValues<T>(previous: Record<string, T>, next: Record<string, T>): Record<string, T> {
    const keys = Object.keys(next)
    const result: Record<string, T> = {}
    let hasChanges = keys.length !== Object.keys(previous).length

    for (const key of keys) {
        const isReusable = Object.prototype.hasOwnProperty.call(previous, key) && isEqual(previous[key], next[key])
        result[key] = isReusable ? previous[key] : next[key]
        hasChanges ||= !isReusable
    }

    return hasChanges ? result : previous
}

/**
 * Keeps the same reference between renders for as long as the content is the same.
 */
export function useStableValue<T>(value: T): T {
    const ref = useRef(value)

    if (!isEqual(ref.current, value)) {
        ref.current = value
    }

    return ref.current
}
