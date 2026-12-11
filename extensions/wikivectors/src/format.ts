// Turns WikiVectors API replies into Markdown for Raycast. No Raycast imports, so it runs under node --test.

export interface Passage {
  ref?: number
  title: string
  section?: string | null
  text: string
  url: string
  permalink: string
  revision_id?: number
  attribution?: string | null
  score?: number
}

export interface Answer {
  answered: boolean
  answer?: string | null
  detail?: string | null
  no_answer_reason?: string | null
  sources?: Passage[]
}

// Quote text as a Markdown block quote; escape a leading # or > so page text can't become a heading.
function quote(text: string): string {
  return text
    .split("\n")
    .map((line) => "> " + line.replace(/^(\s*)([#>])/, "$1\\$2"))
    .join("\n")
}

function heading(p: Passage): string {
  return p.section ? `${p.title} › ${p.section}` : p.title
}

function credit(p: Passage): string {
  return p.attribution || `"${p.title}" by Wikipedia contributors, CC BY-SA 4.0, ${p.permalink}`
}

export function passageMarkdown(p: Passage): string {
  return `## ${heading(p)}\n\n${quote(p.text)}\n\n[${p.title} on Wikipedia](${p.url})\n\n_${credit(p)}_`
}

export function answerMarkdown(question: string, a: Answer): string {
  const sources = a.sources || []
  const parts: string[] = []
  if (a.answered && a.answer) {
    parts.push(`# ${a.answer}`)
    if (a.detail) parts.push(a.detail)
  } else {
    parts.push("# No answer")
    parts.push(a.no_answer_reason || "Wikipedia's paragraphs don't answer this clearly, so there is no answer.")
  }
  parts.push(`_Question: ${question}_`)
  if (sources.length) {
    parts.push("---", a.answered ? "**Sources**" : "**Closest paragraphs**")
    for (const [i, s] of sources.entries()) {
      parts.push(`[${s.ref ?? i + 1}] [${heading(s)}](${s.permalink})\n\n${quote(s.text)}`)
    }
    parts.push("_Text from Wikipedia, CC BY-SA 4.0. Each link opens the exact revision used._")
  }
  return parts.join("\n\n")
}

export function citation(p: Passage): string {
  return `${p.text}\n\nSource: ${credit(p)}`
}

export function errorText(e: unknown): string {
  const err = e as { status?: number; code?: string; detail?: string; message?: string }
  if (err?.status === 401) return "WikiVectors didn't accept the API key. Check it in the extension's preferences."
  if (err?.detail) return err.detail
  return err?.message || String(e)
}
