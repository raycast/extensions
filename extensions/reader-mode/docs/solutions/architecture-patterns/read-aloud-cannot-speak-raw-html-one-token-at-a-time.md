---
title: "Read Aloud cannot speak raw HTML one marked token at a time: the element context is gone before the converter sees it"
date: 2026-11-19
category: architecture-patterns
module: reader-mode-raycast-extension
problem_type: architecture_pattern
component: read-aloud
severity: medium
applies_when:
  - "Making Read Aloud speak the prose inside raw HTML in an article's Markdown"
  - "A review finding says raw HTML blocks are silent in Read Aloud and proposes converting each `html` token"
  - "Changing how `speakBlocks` or `speakInlineToken` in src/utils/read-aloud.ts treat `html` tokens"
related_components:
  - src/utils/read-aloud.ts (readAloudText, speakBlocks, speakInlineToken)
  - src/utils/markdown.ts (turndown.remove)
  - src/utils/markdown-source.ts
tags: [read-aloud, say, marked, turndown, raw-html, speech, codex-redesign]
---

# Read Aloud cannot speak raw HTML one marked token at a time

> **Resolved (2026-12-15, mirror issue #7).** `speakBlocks` in `src/utils/read-aloud.ts` now follows the single-pass design under Guidance. `renderWithoutFootnotes` lexes the article, removes footnote references from plain text tokens (brackets written as character references, such as `&#91;^1]`, included), and renders it. Only there can a reference be told apart from `[^…]` in a link, in code or after an escape. linkedom parses the result once, and an iterative walk skips `SILENT_TAGS`. A link reads as "a link" when it is empty or its children are all text that together hold one URL. It is judged from its own children, never its flattened contents: flattening silenced a link that wrapped paragraphs and rescanned every nested link (R14, R17 in review). Any other link is read through like any element. Accepted residuals, chosen by Chris after Codex design rounds:
- A URL written out as text in raw HTML is read as written. Rewriting URLs in text nodes broke code context and labels like `Foo_(bar)`.
- A URL-labeled link inside `<code>` reads as "a link".
- A URL label wrapped in formatting, such as `[*https://x*](u)`, is read as written, and a link holding only an image is silent.
- Footnote-shaped text inside a link label or a raw-HTML `<code>` is dropped (issue #11, predates this fix).
- A footnote id containing `&` or `[`, such as `[^a&amp;b]`, is read aloud. Excluding both from the id keeps a long run of openers linear; real ids are numbers or words.

Two attempts in review failed. An inline marked extension took over links like `[^x](url)`, and its `start` hook rescanned the rest of the input at every inline run. marked's `walkTokens` option is quadratic in the number of tokens: 19.6 s against 70 ms at 240 KB. Inline `code` is still spoken, because it is usually a word in the sentence; only `pre` blocks are silent. The five cases below are tests in `tests/reader.test.ts`. The token walkers and the line numbers cited below are history.

## Context

Read Aloud builds its speech from the article's Markdown. It parses the Markdown with `marked` and walks the tokens (`speakBlocks` and `speakInlineToken` in `src/utils/read-aloud.ts`). Raw HTML arrives as `html` tokens, and both walkers drop them: `// code, hr, html, space, def: nothing to say.` at `src/utils/read-aloud.ts:81` and `// image, html, checkbox: nothing to say.` at `src/utils/read-aloud.ts:117`.

On raycast/extensions#33708, Greptile flagged a P2: prose inside a raw HTML block, such as `<div class="note"><p>…</p></div>`, is never spoken. This session made two attempts to speak it. Both converted one `html` token at a time, and Codex reviewed both:

1. **A regex tag stripper** turned each `html` token into text. Codex round 9 returned PATCH with four defects:
   - script or style text leaked when the element was split across tokens;
   - a quoted `>` in an attribute (`alt="a > diagram"`) or a bare `<` in prose (`< 5 mg`) broke the stripping;
   - code and URLs inside the HTML were spoken;
   - the `<[^>]*>` scan was quadratic on a long run of `<`.
2. **Turndown on each token.** The token was converted back to Markdown with turndown, then spoken. This fixed the attribute, bare-`<` and quadratic defects. Codex round 10 returned **REDESIGN**:
   - **Split elements still leak.** `marked` ends an HTML block at a blank line, so `<div><script>\n\ntrack(42)\n</script>…` arrives as an HTML token followed by a paragraph token holding `track(42)`. The converter never sees the `<script>` that encloses the second token.
   - **`<pre>` without `<code>` is spoken.** Turndown treats `<pre>` as a code fence only when `<code>` is its first child, so `<div><pre>const secret = 42;</pre></div>` reads the code aloud.
   - **Escaped prose is dropped.** Turndown decodes `&lt;div&gt;Important prose&lt;/div&gt;` into literal `<div>…</div>`. `marked` then classifies that as HTML again, and the whole block goes silent.

Codex summed it up: "Repeatedly converting isolated marked tokens cannot establish those guarantees." Chris chose to revert both attempts, and the shipped code drops raw HTML again. The Greptile finding was declined in its thread.

## Guidance

- **Don't add raw-HTML speech inside the token walkers.** A `marked` token is a fragment. It holds no record of the element it opened in (script, style, pre, code), so no per-token converter can tell prose from code or script.
- **Speaking raw HTML properly needs one pass over the whole article.** Build the speech from a single DOM:
  - render the full Markdown to HTML once;
  - parse that HTML once;
  - walk text nodes while skipping `script`, `style`, `pre`, `code`, `img` and comments;
  - keep decoded text as text and never re-parse it.

  This is a separate change, not a fix inside `speakBlocks`.
- **Test any new attempt against the five cases Codex used**, before review:

  ```text
  split:   <div><script>\n\ntrack(42)\n</script>\n<p>Visible.</p></div>   → must not say track(42)
  inline:  Before <script>track(42)</script> after.                        → must not say track(42)
  pre:     <div><pre>const secret = 42;</pre></div>                        → must not say the code
  escaped: <div>&lt;div&gt;Important prose&lt;/div&gt;</div>                → must say "<div>Important prose</div>"
  attrs:   <div><img alt="a > diagram"><p>Real prose.</p></div>            → must say only "Real prose."
  ```

## Why This Matters

Two review rounds and two reverted commits went into learning that the approach itself can't work. The revert commit records the conclusion in one line, but not the cases that prove it. Without them, the next person to pick up this finding will likely build the same per-token converter first.

**Residual in the shipped code.** On the current tree, two of those cases still speak script text, even with raw HTML dropped (probe run 2026-11-19):

- `split` yields `track(42)`. The paragraph token that follows the HTML block is ordinary prose to `speakBlocks`.
- `inline` yields `Before track(42) after.`. `speakInlineToken` drops the `<script>` and `</script>` tags one at a time but speaks the text between them.

Both are limited to Markdown the site serves itself (a `.md` URL, an `Accept: text/markdown` response or a linked Markdown alternate; see `src/utils/markdown-source.ts`). HTML articles never contain these cases, because `src/utils/markdown.ts:34` removes `script` and `style` elements before Read Aloud sees the Markdown. The single-pass design above fixes both, since it knows which element each text node sits in.

## When to Apply

- Before replying to, or acting on, a review finding about raw HTML in Read Aloud.
- Before changing how either walker in `src/utils/read-aloud.ts` treats `html` tokens.
- When choosing how to build speech from Markdown in another extension that gets Markdown from outside sources.

## Examples

Rejected: converting one token at a time inside the walker. This is the round-10 shape, and it was reverted.

```ts
case "html":
  out.push(speakHtml(token.text)); // turndown → marked → speakBlocks, per token
  break;
```

Kept: drop the token, and leave raw-HTML speech to a later single-pass change.

```ts
// code, hr, html, space, def: nothing to say.
```

The Greptile thread on raycast/extensions#33708 (merged 2026-11-18) holds the decline reply, and the revert commit is titled "revert: Read Aloud leaves raw HTML blocks silent".
