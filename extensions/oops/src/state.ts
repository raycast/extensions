import { LocalStorage } from '@raycast/api'

import type { LastRun } from './convert'

const TARGETS_KEY = 'targets'
const LAST_RUN_KEY = 'lastRun'

async function readJSON<T>(key: string, fallback: T): Promise<T> {
  const raw = await LocalStorage.getItem<string>(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    // Corrupt value: start over rather than failing on every run.
    await LocalStorage.removeItem(key)
    return fallback
  }
}

/** Last target chosen for each source layout id. */
export const loadTargets = () => readJSON<Record<string, string>>(TARGETS_KEY, {})

export async function rememberTarget(sourceId: string, targetId: string): Promise<void> {
  const targets = await loadTargets()
  await LocalStorage.setItem(TARGETS_KEY, JSON.stringify({ ...targets, [sourceId]: targetId }))
}

export const loadLastRun = () => readJSON<LastRun | null>(LAST_RUN_KEY, null)
export const saveLastRun = (run: LastRun) => LocalStorage.setItem(LAST_RUN_KEY, JSON.stringify(run))

const ALIASES_KEY = 'sourceAliases'

/** Detected layout id -> the layout the user said the text was really typed in. */
export const loadAliases = () => readJSON<Record<string, string>>(ALIASES_KEY, {})

/** Records a correction of detection, or clears it when the user confirms what detection said. */
export async function setAlias(detectedId: string, actualId: string): Promise<void> {
  const aliases = await loadAliases()
  if (detectedId === actualId) delete aliases[detectedId]
  else aliases[detectedId] = actualId
  await LocalStorage.setItem(ALIASES_KEY, JSON.stringify(aliases))
}

const RECENT_KEY = 'recentTargets'
const RECENT_MAX = 10

/** Target layout ids, most recently used first. */
export const loadRecent = () => readJSON<string[]>(RECENT_KEY, [])

export async function pushRecent(targetId: string): Promise<void> {
  const recent = await loadRecent()
  await LocalStorage.setItem(
    RECENT_KEY,
    JSON.stringify([targetId, ...recent.filter((id) => id !== targetId)].slice(0, RECENT_MAX)),
  )
}
