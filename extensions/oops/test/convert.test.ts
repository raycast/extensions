import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  convert,
  detectSource,
  type LastRun,
  type LayoutMaps,
  pickTarget,
  planRun,
  targetOrder,
} from '../src/convert.ts'
import { layout } from './helpers.ts'

const abc = layout('ABC')
const persian = layout('Persian-ISIRI2901')
const russian = layout('Russian')
const arabic = layout('Arabic')
const arabicPC = layout('ArabicPC')
const greek = layout('Greek')

const two: LayoutMaps[] = [abc, persian]
const three: LayoutMaps[] = [abc, persian, russian]

test('converts English-layout typing to Persian', () => {
  assert.equal(convert('sghl ucdcl', abc.map, persian.map), 'سلام عزیزم')
})

test('converts Persian-layout typing back to English', () => {
  assert.equal(convert('سلام عزیزم', persian.map, abc.map), 'sghl ucdcl')
})

test('keeps digits as typed in both directions', () => {
  assert.equal(convert('sghl 123', abc.map, persian.map), 'سلام 123')
  assert.equal(convert('سلام ۱۲۳', persian.map, abc.map), 'sghl ۱۲۳')
})

test('maps the Persian half-space back to Shift+B, so a capital B survives', () => {
  const zwnj = '\u200c'
  assert.equal(convert('Bob', abc.map, persian.map), `${zwnj}خذ`)
  assert.equal(convert(`${zwnj}خذ`, persian.map, abc.map), 'Bob')
})

test('keeps Arabic-Indic and Persian digits as typed', () => {
  assert.equal(convert('مرحبا ١٢٣', arabicPC.map, abc.map), 'lvpfh ١٢٣')
  assert.equal(convert('lvpfh 123', abc.map, arabicPC.map), 'مرحبا 123')
  assert.equal(convert('sghl ۴۵۶', abc.map, persian.map), 'سلام ۴۵۶')
  // Digits alone say nothing about the layout: the active one wins.
  assert.equal(detectSource('١٢٣ ۴۵۶', [abc, arabicPC], abc.id), abc.id)
  assert.equal(detectSource('١٢٣ ۴۵۶', [abc, arabicPC], arabicPC.id), arabicPC.id)
})

test('Arabic lam-alef keys round-trip, capitals included', () => {
  // ArabicPC B types "لا"; Shift+B, Shift+G and Shift+T type "لآ", "لأ" and "لإ".
  for (const word of ['Bob', 'Got', 'To', 'Best', 'table', 'about']) {
    assert.equal(convert(convert(word, abc.map, arabicPC.map), arabicPC.map, abc.map), word, word)
  }
})

test('known limit: "gh" typed on ArabicPC reads back as the lam-alef key', () => {
  // G then H types "لا", exactly what B types; B is far more common, so it wins.
  assert.equal(convert(convert('ghost', abc.map, arabicPC.map), arabicPC.map, abc.map), 'bost')
})

test('groups a key output whose parts no single key types (Hebrew Shift+A types "שׁ")', () => {
  const hebrew = layout('Hebrew')
  assert.equal(convert('A', abc.map, hebrew.map), 'שׁ')
  assert.equal(convert('שׁ', hebrew.map, abc.map), 'A')
})

test('leaves characters with no key on the target untouched', () => {
  assert.equal(convert('sghl 🙂', abc.map, persian.map), 'سلام 🙂')
})

test('detects the source layout from layout-unique characters', () => {
  assert.equal(detectSource('sghl ucdcl', two), abc.id)
  assert.equal(detectSource('سلام', two), persian.id)
  assert.equal(detectSource('ghbdtn', three), abc.id)
  assert.equal(detectSource('привет', three), russian.id)
})

test('digits do not count towards detection; ties go to the active layout', () => {
  assert.equal(detectSource('123 !', two, persian.id), persian.id)
  assert.equal(detectSource('123 !', two, abc.id), abc.id)
})

test('mixed text goes to the layout with more unique characters', () => {
  assert.equal(detectSource('sghl ucdcl سلام', two), abc.id)
})

test('tells Persian from Arabic by Persian-only letters, otherwise by the active layout', () => {
  const both: LayoutMaps[] = [abc, persian, arabic]
  // ی and ک exist only on Persian, so this is Persian whichever layout is active.
  assert.equal(detectSource('عزیزم', both, arabic.id), persian.id)
  // Persian Standard can type every Arabic letter (ك and ي on Shift), so Arabic text is ambiguous.
  assert.equal(detectSource('كتاب', both, arabic.id), arabic.id)
  assert.equal(detectSource('كتاب', both, persian.id), persian.id)
})

test('target order puts the remembered layout first and skips the source', () => {
  assert.deepEqual(targetOrder('a', ['a', 'b', 'c']), ['b', 'c'])
  assert.deepEqual(targetOrder('a', ['a', 'b', 'c'], 'c'), ['c', 'b'])
  assert.deepEqual(targetOrder('a', ['a', 'b'], 'gone.layout'), ['b'])
})

test('picks the first target that changes the text', () => {
  assert.deepEqual(pickTarget('sghl', abc.map, [persian, russian]), { id: persian.id, result: 'سلام' })
})

test('cycling moves to the next target and wraps around', () => {
  const order = [persian, russian]
  assert.deepEqual(pickTarget('sghl', abc.map, order, persian.id), { id: russian.id, result: 'ыпрд' })
  assert.deepEqual(pickTarget('sghl', abc.map, order, russian.id), { id: persian.id, result: 'سلام' })
})

test('returns nothing when no layout changes the text', () => {
  assert.equal(pickTarget('123', abc.map, [persian]), undefined)
})

// Simulates consecutive Fix It runs the way the command does: remembering each pick, then running again.
function runs(count: number, text: string, layouts: LayoutMaps[]): string[] {
  const remembered: Record<string, string> = {}
  let last: LastRun | null = null
  const picks: string[] = []
  for (let i = 0; i < count; i++) {
    const now = 1_000_000 + i * 1000
    const plan = planRun({ text, layouts, activeId: abc.id, remembered, last, now })
    assert.ok(plan.pick)
    picks.push(plan.pick.id)
    remembered[plan.sourceId] = plan.pick.id
    last = {
      input: plan.input,
      output: plan.pick.result,
      sourceId: plan.sourceId,
      targetId: plan.pick.id,
      order: plan.order,
      at: now,
    }
  }
  return picks
}

test('cycling across real runs visits every target, then wraps', () => {
  const four: LayoutMaps[] = [abc, persian, russian, greek]
  assert.deepEqual(runs(4, 'sghl', four), [persian.id, russian.id, greek.id, persian.id])
})

test('cycling also works when the previous result is what gets converted (clipboard)', () => {
  const four: LayoutMaps[] = [abc, persian, russian, greek]
  const first = planRun({ text: 'sghl', layouts: four, activeId: abc.id, remembered: {}, last: null, now: 0 })
  const last: LastRun = {
    input: 'sghl',
    output: first.pick!.result,
    sourceId: abc.id,
    targetId: first.pick!.id,
    order: first.order,
    at: 0,
  }
  const second = planRun({
    text: first.pick!.result,
    layouts: four,
    activeId: persian.id,
    remembered: { [abc.id]: persian.id },
    last,
    now: 5000,
  })
  assert.equal(second.input, 'sghl')
  assert.equal(second.pick!.id, russian.id)
})

test('after the cycle window, the remembered target is used first', () => {
  const three: LayoutMaps[] = [abc, persian, russian]
  const last: LastRun = {
    input: 'sghl',
    output: 'ыпрд',
    sourceId: abc.id,
    targetId: russian.id,
    order: [persian.id, russian.id],
    at: 0,
  }
  const plan = planRun({
    text: 'ghbdtn',
    layouts: three,
    activeId: abc.id,
    remembered: { [abc.id]: russian.id },
    last,
    now: 60_000,
  })
  assert.deepEqual(plan.pick, { id: russian.id, result: 'привет' })
})

test('cycling with a saved order that has no usable layout left starts over instead of failing', () => {
  const three: LayoutMaps[] = [abc, persian, russian]
  const stale = { input: 'sghl', output: 'سلام', sourceId: abc.id, targetId: persian.id, at: 0 } as unknown as LastRun
  assert.deepEqual(planRun({ text: 'sghl', layouts: three, remembered: {}, last: stale, now: 1000 }).pick, {
    id: persian.id,
    result: 'سلام',
  })
  const gone: LastRun = { ...stale, order: ['disabled.layout'] }
  assert.ok(planRun({ text: 'sghl', layouts: three, remembered: {}, last: gone, now: 1000 }).pick)
})

test('target order: remembered, then recent, then the rest, without duplicates or stale ids', () => {
  assert.deepEqual(targetOrder('a', ['a', 'b', 'c', 'd'], 'c', ['d', 'c', 'gone']), ['c', 'd', 'b'])
  assert.deepEqual(targetOrder('a', ['a', 'b', 'c', 'd'], undefined, ['d']), ['d', 'b', 'c'])
  assert.deepEqual(targetOrder('a', ['a', 'b', 'c'], 'a', ['a']), ['b', 'c'])
})

test('Fix It asks for the picker only with 3+ layouts and no remembered target', () => {
  const plan = (layouts: LayoutMaps[], remembered: Record<string, string>) =>
    planRun({ text: 'sghl', layouts, activeId: abc.id, remembered, last: null, now: 0 }).needsPicker
  assert.equal(plan([abc, persian], {}), false)
  assert.equal(plan([abc, persian, russian], {}), true)
  assert.equal(plan([abc, persian, russian], { [abc.id]: russian.id }), false)
  assert.equal(plan([abc, persian, russian], { [abc.id]: 'disabled.layout' }), true)
})

test('Fix It never asks for the picker while cycling', () => {
  const three: LayoutMaps[] = [abc, persian, russian]
  const last: LastRun = {
    input: 'sghl',
    output: 'سلام',
    sourceId: abc.id,
    targetId: persian.id,
    order: [persian.id, russian.id],
    at: 0,
  }
  const plan = planRun({ text: 'sghl', layouts: three, activeId: abc.id, remembered: {}, last, now: 1000 })
  assert.equal(plan.needsPicker, false)
  assert.equal(plan.pick?.id, russian.id)
})

test('no picker when only one layout would change the text', () => {
  const us = layout('US') // types the same letters as ABC
  const plan = planRun({
    text: 'sghl',
    layouts: [abc, persian, us],
    activeId: abc.id,
    remembered: {},
    last: null,
    now: 0,
  })
  assert.equal(plan.needsPicker, false)
  assert.deepEqual(plan.pick, { id: persian.id, result: 'سلام' })
})

test('a correction only breaks ties, never overrides text one layout alone can type', () => {
  const layouts: LayoutMaps[] = [abc, persian, arabic]
  const corrections = { [persian.id]: arabic.id }
  // Letters both layouts type: detection says Persian, the correction makes it Arabic.
  assert.equal(detectSource('سلام', layouts, persian.id), persian.id)
  assert.equal(detectSource('سلام', layouts, persian.id, corrections), arabic.id)
  // Persian-only letters: still Persian, whatever the correction says.
  assert.equal(detectSource('گچپژ', layouts, persian.id, corrections), persian.id)
  // A correction to a layout that is not enabled is ignored.
  assert.equal(detectSource('سلام', [abc, persian], persian.id, corrections), persian.id)
})

test('Fix It applies a corrected detection and reports both ids', () => {
  const ukrainian = layout('Ukrainian-PC')
  const layouts: LayoutMaps[] = [abc, russian, ukrainian]
  // Letters both Cyrillic layouts type: the active layout decides, then the user's correction applies.
  const plan = planRun({
    text: 'дом',
    layouts,
    activeId: ukrainian.id,
    remembered: { [russian.id]: abc.id },
    aliases: { [ukrainian.id]: russian.id },
    last: null,
    now: 0,
  })
  assert.equal(plan.detectedId, ukrainian.id)
  assert.equal(plan.sourceId, russian.id)
  assert.equal(plan.needsPicker, false)
  assert.equal(plan.pick?.id, abc.id)
})
