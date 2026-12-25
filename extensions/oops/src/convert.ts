// Pure conversion logic: no Raycast imports, so it can be unit-tested with `node --test`.

/** Key code -> [plain, shifted] character, as produced by `layout-helper map <id>`. */
export type KeyMap = Record<string, [string, string]>

export type LayoutMaps = { id: string; map: KeyMap }

const SPACE_KEY = '49'
const isDigit = (ch: string) => /\p{Nd}/u.test(ch)

// Space last: a character typed on several keys (the Persian half-space is on Shift+B and Shift+Space) maps
// back to the letter key, because a capital B is far more likely than Shift+Space in wrong-layout text.
function orderedCodes(map: KeyMap): string[] {
  return Object.keys(map).sort((a, b) => (a === SPACE_KEY ? 1 : b === SPACE_KEY ? -1 : Number(a) - Number(b)))
}

/** Every character a layout can type, split into code points (some keys type several). Digits excluded. */
function typeable(map: KeyMap): Set<string> {
  return new Set(
    Object.values(map)
      .flat()
      .flatMap((out) => Array.from(out))
      .filter((ch) => !isDigit(ch)),
  )
}

/**
 * Decides which layout the text was typed in. A layout scores first by how many of the text's characters
 * it can type at all, then by how many of them only it can type (Persian ی versus Arabic ي, for example).
 * Digits stay as typed, so they say nothing. Remaining ties go to the active layout, then to the first one.
 *
 * `corrections` (detected id -> the layout the user said it really was) only break ties: when the layout that would
 * win a tie has a correction that fits the text just as well, the correction wins. Text only one layout can type is
 * never redirected.
 */
export function detectSource(
  text: string,
  layouts: LayoutMaps[],
  activeId?: string,
  corrections: Record<string, string> = {},
): string {
  const sets = layouts.map(({ map }) => typeable(map))
  const chars = Array.from(text).filter((ch) => !isDigit(ch) && !/\s/u.test(ch))
  const scores = sets.map((set, i) => {
    const covered = chars.filter((ch) => set.has(ch))
    const unique = covered.filter((ch) => !sets.some((other, j) => j !== i && other.has(ch)))
    return [covered.length, unique.length] as const
  })
  const better = (a: readonly number[], b: readonly number[]) => a[0] - b[0] || a[1] - b[1]
  const best = scores.reduce((max, score) => (better(score, max) > 0 ? score : max))
  const tied = layouts.filter((_, i) => better(scores[i], best) === 0)
  const winner = (tied.find((l) => l.id === activeId) ?? tied[0]).id
  const corrected = corrections[winner]
  return corrected && tied.some((l) => l.id === corrected) ? corrected : winner
}

/**
 * Maps the text key by key onto the target layout. Keys can type several code points (Hebrew Shift+A types
 * "שׁ"), so the longest key output that matches is used. Digits stay as typed.
 */
export function convert(text: string, from: KeyMap, to: KeyMap): string {
  const table = new Map<string, string>()
  // Plain layer first: an output on both layers maps by its plain key.
  for (const shift of [0, 1]) {
    for (const code of orderedCodes(from)) {
      const out = from[code][shift]
      const target = to[code]?.[shift]
      if (out && target && !isDigit(out) && !table.has(out)) table.set(out, target)
    }
  }
  // Longest match wins, so a key typing several code points converts as one key. Known limit: when single keys
  // type the same sequence (ArabicPC B types "لا", as do G then H), the one key wins, because B is far more
  // common than "gh": "ghost" comes back as "bost".
  const longest = Math.max(1, ...[...table.keys()].map((k) => Array.from(k).length))
  const chars = Array.from(text)
  let result = ''
  for (let i = 0; i < chars.length;) {
    let len = Math.min(longest, chars.length - i)
    for (; len > 1 && !table.has(chars.slice(i, i + len).join('')); len--);
    const piece = chars.slice(i, i + len).join('')
    result += table.get(piece) ?? piece
    i += len
  }
  return result
}

/**
 * Targets in preference order: the remembered one first, then recently used targets (most recent first), then the
 * rest in system order. The source and layouts no longer enabled are left out.
 */
export function targetOrder(
  sourceId: string,
  layoutIds: string[],
  rememberedId?: string,
  recent: string[] = [],
): string[] {
  const others = layoutIds.filter((id) => id !== sourceId)
  const preferred = [rememberedId, ...recent].filter((id): id is string => !!id && others.includes(id))
  return [...new Set([...preferred, ...others])]
}

/**
 * Picks the target: the first in `order` that changes the text, or, when cycling, the next one after
 * `afterId` (wrapping around). Returns undefined when no layout changes the text.
 */
export function pickTarget(
  text: string,
  source: KeyMap,
  order: LayoutMaps[],
  afterId?: string,
): { id: string; result: string } | undefined {
  const start = afterId ? order.findIndex((l) => l.id === afterId) + 1 : 0
  for (let i = 0; i < order.length; i++) {
    const layout = order[(start + i) % order.length]
    const result = convert(text, source, layout.map)
    if (result !== text) return { id: layout.id, result }
  }
  return undefined
}

// ---- One Fix It run: pure, so cycling across runs can be unit-tested. ----

/** Runs within this window on the same text cycle to the next target instead of starting over. */
export const CYCLE_WINDOW_MS = 10_000

export type LastRun = {
  input: string
  output: string
  sourceId: string
  targetId: string
  /** Target order of the cycle this run belongs to, kept so cycling walks it instead of re-sorting. */
  order: string[]
  at: number
}

export type RunPlan = {
  input: string
  /** What detection said, before any correction the user made. */
  detectedId: string
  sourceId: string
  order: string[]
  pick?: { id: string; result: string }
  /** No target remembered for this source and at least two layouts would change the text: let the user pick. */
  needsPicker: boolean
}

export function planRun(opts: {
  text: string
  layouts: LayoutMaps[]
  activeId?: string
  remembered: Record<string, string>
  recent?: string[]
  aliases?: Record<string, string>
  last: LastRun | null
  now: number
}): RunPlan {
  const { text, layouts, activeId, remembered, recent = [], aliases = {}, last, now } = opts
  const ids = layouts.map((l) => l.id)
  const mapOf = (id: string) => layouts.find((l) => l.id === id)!.map

  // Same text again shortly after a run (still selected, or our own result on the clipboard): cycle through the
  // order that run used. A saved order with no usable layout left (older state, layouts disabled) starts over.
  const cycleOrder = (last?.order ?? []).filter((id) => ids.includes(id) && id !== last?.sourceId)
  const cycling =
    last !== null &&
    now - last.at < CYCLE_WINDOW_MS &&
    (text === last.input || text === last.output) &&
    ids.includes(last.sourceId) &&
    cycleOrder.length > 0

  const input = cycling ? last.input : text
  const detectedId = detectSource(input, layouts, activeId)
  const sourceId = cycling ? last.sourceId : detectSource(input, layouts, activeId, aliases)
  const order = cycling ? cycleOrder : targetOrder(sourceId, ids, remembered[sourceId], recent)
  const targets = order.map((id) => ({ id, map: mapOf(id) }))
  const changing = targets.filter((t) => convert(input, mapOf(sourceId), t.map) !== input).length
  const needsPicker = !cycling && !ids.includes(remembered[sourceId]) && changing >= 2

  const pick = pickTarget(input, mapOf(sourceId), targets, cycling ? last.targetId : undefined)
  return { input, detectedId, sourceId, order, pick, needsPicker }
}
