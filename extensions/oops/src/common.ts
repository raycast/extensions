// Raycast-side pieces shared by Fix It and Fix It As….
import { Clipboard, getSelectedText } from '@raycast/api'

import type { LayoutMaps } from './convert'
import { keyMap, type Layout, listLayouts, selectLayout } from './helper'
import { pushRecent, rememberTarget, saveLastRun, setAlias } from './state'

export type Arguments = { text?: string }
/** Passed from Fix It to Fix It as, so the picker starts from the same source. */
export type PickerContext = { detectedId?: string; sourceId?: string }

/** The text to convert: the command's Text argument, else the selected text, else the clipboard. */
export async function readInput(argText?: string): Promise<string> {
  if (argText?.trim()) return argText
  try {
    const selected = await getSelectedText()
    if (selected.trim()) return selected
  } catch {
    // Nothing selected in the frontmost app: use the clipboard instead.
  }
  return (await Clipboard.readText()) ?? ''
}

/** The keyboard layouts enabled in macOS; at least two are needed to convert between. */
export async function usableLayouts(): Promise<Layout[]> {
  const layouts = await listLayouts()
  if (layouts.length < 2) {
    throw new Error('Enable at least two keyboard layouts (System Settings → Keyboard → Input Sources).')
  }
  return layouts
}

export const keyMaps = (layouts: Layout[]): Promise<LayoutMaps[]> =>
  Promise.all(layouts.map(async (l) => ({ id: l.id, map: await keyMap(l.id) })))

// Counts code points, so an emoji is never cut in half.
export function short(s: string, max = 20): string {
  const chars = Array.from(s)
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : s
}

/** Copies the result, switches the keyboard and records the choice for next time. */
export async function applyConversion(run: {
  input: string
  result: string
  /** What detection said; when it differs from sourceId the user corrected it, and that is remembered. */
  detectedId?: string
  sourceId: string
  targetId: string
  order: string[]
}): Promise<void> {
  await Clipboard.copy(run.result)
  await selectLayout(run.targetId)
  if (run.detectedId) await setAlias(run.detectedId, run.sourceId)
  await rememberTarget(run.sourceId, run.targetId)
  await pushRecent(run.targetId)
  await saveLastRun({
    input: run.input,
    output: run.result,
    sourceId: run.sourceId,
    targetId: run.targetId,
    order: run.order,
    at: Date.now(),
  })
}
