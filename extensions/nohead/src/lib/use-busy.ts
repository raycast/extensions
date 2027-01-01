import { useState } from "react"

/**
 * Runs work once at a time: a second ⌘↵ while it runs does nothing, rather
 * than save or upload again. `once` gives what the work gives, or undefined
 * when it didn't run. Work that returns nothing at once had nothing to wait
 * for, and never shows as busy.
 */
export function oneAtATime(setBusy: (busy: boolean) => void) {
  let running = false
  return async function once<T>(work: () => Promise<T> | undefined): Promise<T | undefined> {
    if (running) return undefined
    const pending = work()
    if (!pending) return undefined
    running = true
    setBusy(true)
    try {
      return await pending
    } finally {
      running = false
      setBusy(false)
    }
  }
}

/** A form's `once`, and whether it's busy, for the form's loading bar. */
export function useBusy() {
  const [busy, setBusy] = useState(false)
  const [once] = useState(() => oneAtATime(setBusy))
  return [busy, once] as const
}
