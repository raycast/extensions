import { readdirSync, readFileSync } from 'node:fs'

import type { KeyMap } from '../src/convert.ts'

export type Fixture = { id: string; name: string; map: KeyMap }

// Real key maps of every layout installed on macOS, dumped by `npm run fixtures`.
const dir = new URL('fixtures/layouts/', import.meta.url)

export const allLayouts: Fixture[] = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')))

export function layout(name: string): Fixture {
  const found = allLayouts.find((l) => l.id === `com.apple.keylayout.${name}`)
  if (!found) throw new Error(`No fixture for ${name}: run npm run fixtures`)
  return found
}
