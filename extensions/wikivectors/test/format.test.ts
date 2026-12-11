import { test } from "node:test"
import assert from "node:assert/strict"
import { answerMarkdown, citation, errorText, passageMarkdown } from "../src/format.ts"

const source = {
  ref: 1,
  title: "Eiffel Tower",
  section: "",
  text: "The tower is 330 metres (1,083 ft) tall.",
  url: "https://en.wikipedia.org/wiki/Eiffel_Tower",
  permalink: "https://en.wikipedia.org/w/index.php?oldid=1388342093",
  revision_id: 1388342093,
  attribution:
    '"Eiffel Tower" by Wikipedia contributors, CC BY-SA 4.0, https://en.wikipedia.org/w/index.php?oldid=1388342093',
}

test("answer shows the short answer, the cited sentence and each source with its link", () => {
  const md = answerMarkdown("how tall is the eiffel tower", {
    answered: true,
    answer: "330 metres (1,083 ft)",
    detail: "The Eiffel Tower is 330 metres (1,083 ft) tall [1].",
    sources: [source],
  })
  assert.match(md, /^# 330 metres \(1,083 ft\)/)
  assert.match(md, /The Eiffel Tower is 330 metres \(1,083 ft\) tall \[1\]\./)
  assert.match(md, /\[1\] \[Eiffel Tower\]\(https:\/\/en\.wikipedia\.org\/w\/index\.php\?oldid=1388342093\)/)
  assert.match(md, /> The tower is 330 metres/)
  assert.match(md, /CC BY-SA 4\.0/)
})

test("no answer says so plainly and never makes one up", () => {
  const md = answerMarkdown("what did napoleon eat on 3 may 1805", {
    answered: false,
    answer: null,
    no_answer_reason: "The passages don't say.",
    sources: [],
  })
  assert.match(md, /^# No answer/)
  assert.match(md, /The passages don't say\./)
  assert.doesNotMatch(md, /undefined|null/)
})

test("a section shows after the title; markdown in page text cannot break the page", () => {
  const md = passageMarkdown({ ...source, section: "Height", text: "# not a heading\nline two" })
  assert.match(md, /^## Eiffel Tower › Height/)
  assert.match(md, /> \\# not a heading\n> line two/)
})

test("citation copies the text with its credit line", () => {
  assert.equal(citation(source), `${source.text}\n\nSource: ${source.attribution}`)
})

test("errors read as plain words", () => {
  assert.match(errorText({ status: 401, code: "unauthorized", detail: "bad key" }), /API key/)
  assert.match(errorText({ status: 402, code: "out_of_credit", detail: "No calls left." }), /No calls left\./)
  assert.match(errorText({ status: 429, code: "rate_limited", detail: "slow down" }), /slow down/)
  assert.match(errorText(new Error("fetch failed")), /fetch failed/)
})
