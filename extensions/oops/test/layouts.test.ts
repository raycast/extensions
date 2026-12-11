// Runs the conversion against the real key map of every keyboard layout installed on macOS.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { convert, detectSource, type KeyMap } from '../src/convert.ts'
import { allLayouts, layout } from './helpers.ts'

const abc = layout('ABC')
const isDigit = (ch: string) => /\p{Nd}/u.test(ch)
const hasLatin = (s: string) => /\p{Script=Latin}/u.test(s)

// Real words typed on the wrong layout, per language.
const words: [layout: string, typed: string, meant: string][] = [
  ['Persian-ISIRI2901', 'sghl ucdcl', 'سلام عزیزم'],
  ['Persian', 'sghl', 'سلام'],
  ['ArabicPC', 'lvpfh', 'مرحبا'],
  ['Russian', 'ghbdtn', 'привет'],
  ['Ukrainian-PC', 'ghbdsn', 'привіт'],
  ['Bulgarian-Phonetic', 'zdrawej', 'здравей'],
  ['Hebrew', 'akuo', 'שלום'],
  ['Greek', 'geia', 'γεια'],
]

describe('real words in each language', () => {
  for (const [name, typed, meant] of words) {
    test(`${name}: ${typed} ⇄ ${meant}`, () => {
      const target = layout(name)
      assert.equal(convert(typed, abc.map, target.map), meant)
      assert.equal(convert(meant, target.map, abc.map), typed)
      assert.equal(detectSource(typed, [abc, target], target.id), abc.id)
      assert.equal(detectSource(meant, [abc, target], abc.id), target.id)
    })
  }
})

/** Every [plain|shifted] position of a layout whose output appears nowhere else in it. */
function unambiguousKeys(map: KeyMap): [code: string, shift: number][] {
  const count = new Map<string, number>()
  for (const ch of Object.values(map).flat()) if (ch) count.set(ch, (count.get(ch) ?? 0) + 1)
  return Object.entries(map).flatMap(([code, chars]) =>
    chars.flatMap((ch, shift) =>
      ch && !isDigit(ch) && count.get(ch) === 1 ? [[code, shift] as [string, number]] : [],
    ),
  )
}

describe('every installed layout round-trips with ABC', () => {
  for (const target of allLayouts) {
    if (target.id === abc.id) continue
    test(target.name, () => {
      // Keys whose character is unique on both layouts must survive ABC → layout → ABC and back.
      const abcKeys = new Set(unambiguousKeys(abc.map).map(([c, s]) => `${c}:${s}`))
      for (const [code, shift] of unambiguousKeys(target.map)) {
        if (!abcKeys.has(`${code}:${shift}`)) continue
        const typed = abc.map[code][shift]
        const meant = target.map[code][shift]
        if (isDigit(typed)) continue
        assert.equal(convert(typed, abc.map, target.map), meant, `key ${code}${shift ? ' + shift' : ''}`)
        assert.equal(convert(meant, target.map, abc.map), typed, `key ${code}${shift ? ' + shift' : ''}`)
      }
    })
  }
})

describe('every non-Latin layout is told apart from ABC', () => {
  const phrase = 'the quick brown fox jumps over the lazy dog'
  for (const target of allLayouts) {
    const converted = convert(phrase, abc.map, target.map)
    if (target.id === abc.id || hasLatin(converted)) continue
    test(target.name, () => {
      const pair = [abc, target]
      assert.equal(detectSource(converted, pair, abc.id), target.id)
      assert.equal(detectSource(phrase, pair, target.id), abc.id)
    })
  }
})
