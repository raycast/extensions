import { parseHTML } from "linkedom";
import { marked, type Token, type Tokens } from "marked";
import { decodeEntities } from "./markdown-source";

/** litomore's Say extension, launched through the raycast-cross-extension convention. */
export const SAY_EXTENSION = {
  owner: "litomore",
  name: "say",
  speakCommand: "typeToSay",
  stopCommand: "stopRunningSay",
} as const;

/**
 * Why Raycast couldn't launch Say, read from its launchCommand error: "Command not found: …" when
 * Say isn't installed, "No enabled command: …" when it's installed but disabled.
 */
export function sayUnavailable(errorMessage: string): "not-installed" | "disabled" | undefined {
  if (errorMessage.startsWith("Command not found")) return "not-installed";
  if (errorMessage.startsWith("No enabled command")) return "disabled";
  return undefined;
}

/**
 * What Say reads: the title as written, then the article's text, one block per paragraph, heading,
 * list item or table row. Read from the rendered article rather than by stripping syntax, so a
 * voice never reads out a pipe, a tilde or a URL: code blocks, scripts and images are skipped,
 * links read as their text (a bare URL as "a link"), and table cells are joined with commas.
 * Footnotes are skipped, as a narrator would.
 */
export function readAloudText(title: string, bodyMarkdown: string): string {
  const blocks = speakBlocks(dropFootnoteDefinitions(bodyMarkdown));
  return [decodeEntities(title).trim(), ...blocks].filter(Boolean).join("\n\n");
}

const FOOTNOTE_DEFINITION = /^ {0,3}\[\^[^\]\s]+\]:/;
const INDENTED = /^(?: {4}|\t)/;

/**
 * Removes each footnote definition: its "[^id]:" line and the indented lines that continue it,
 * blank lines between them included. marked has no footnotes, so left in, a definition is lexed as
 * a link definition, a paragraph or an indented code block depending on its shape. The "[^id]"
 * references left in the text are dropped by renderWithoutFootnotes.
 */
function dropFootnoteDefinitions(markdown: string): string {
  const lines = markdown.split("\n");
  const kept: string[] = [];
  let inDefinition = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (FOOTNOTE_DEFINITION.test(line)) {
      inDefinition = true;
      continue;
    }
    if (inDefinition) {
      if (INDENTED.test(line)) continue;
      if (!line.trim()) {
        let next = i + 1;
        while (next < lines.length && !lines[next].trim()) next++;
        if (next < lines.length && INDENTED.test(lines[next])) continue;
      }
      inDefinition = false;
    }
    kept.push(line);
  }
  return kept.join("\n");
}

// A footnote reference, "[^id]", with either bracket also matched as a character reference
// (&#91; &#x5B; &lsqb; &lbrack;), since a text token's text is not decoded until linkedom parses it.
// Entity names are case-sensitive, so no "i" flag. The id excludes "[" and "&", which start the
// next possible reference, so a long run of openers is scanned in linear time. Accepted residual
// (Chris, after Codex review): an id containing "&" or "[", such as [^a&amp;b], is read aloud.
const OPEN = String.raw`(?:\[|&#0*91;|&#[xX]0*5[bB];|&lsqb;|&lbrack;)`;
const CLOSE = String.raw`(?:\]|&#0*93;|&#[xX]0*5[dD];|&rsqb;|&rbrack;)`;
const FOOTNOTE_REFERENCE = new RegExp(String.raw`${OPEN}\^[^\]\s&[]+${CLOSE}:?`, "g");

/**
 * The article as HTML, with its footnote references ("[^1]") removed. marked has no footnotes, so
 * they arrive as text; they are removed from plain text tokens only, after marked has lexed links,
 * code and escapes, so "[^x](url)", `[^x]` and \\[^x] keep theirs. The tokens are walked here
 * rather than with marked's walkTokens option, which is quadratic in the number of tokens.
 */
function renderWithoutFootnotes(markdown: string): string {
  const tokens = marked.lexer(markdown);
  const stack: Token[] = [...tokens];
  while (stack.length) {
    const token = stack.pop()! as Token & {
      tokens?: Token[];
      items?: Tokens.ListItem[];
      header?: Tokens.TableCell[];
      rows?: Tokens.TableCell[][];
    };
    if (token.type === "text" && !token.tokens?.length) {
      token.text = token.text.replace(FOOTNOTE_REFERENCE, "");
    }
    // One push per child: spreading a long token list into push() overflows the call stack.
    const children = [
      ...(token.tokens ?? []),
      ...(token.items ?? []).flatMap((item) => item.tokens),
      ...(token.header ?? []).flatMap((cell) => cell.tokens),
      ...(token.rows ?? []).flatMap((row) => row.flatMap((cell) => cell.tokens)),
    ];
    for (const child of children) stack.push(child);
  }
  return marked.parser(tokens);
}

/** Elements whose text is never spoken: code blocks, scripts and styles, and other non-prose. */
const SILENT_TAGS = new Set([
  "HEAD",
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "PRE",
  "IMG",
  "SVG",
  "IFRAME",
  "TEXTAREA",
]);

/** Elements that start a new spoken block. Table rows are handled on their own. */
const BLOCK_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "CAPTION",
  "DD",
  "DETAILS",
  "DIV",
  "DL",
  "DT",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "HR",
  "LI",
  "MAIN",
  "NAV",
  "OL",
  "P",
  "SECTION",
  "SUMMARY",
  "TABLE",
  "TBODY",
  "THEAD",
  "TFOOT",
  "UL",
]);

const URL_LIKE = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.|mailto:)\S*$/i;

const tagOf = (node: Node) => (node as Element).tagName.toUpperCase();

/** Child nodes in document order, ready to push onto a stack that pops the first child first. */
const childrenForStack = (node: Node) => Array.from(node.childNodes).reverse();

const childrenOf = (node: Node) => Array.from(node.childNodes);

/**
 * Whether a link reads as "a link": it is empty, or its children are all text (an "&amp;" splits a
 * URL into several text nodes) that together hold one URL. Judged from the link's own children,
 * never its flattened descendants, so a link wrapping blocks is read through like any element, and
 * no link rescans what is inside it. A URL wrapped in formatting, such as [*https://x*](u), is read
 * as written, and a link holding only an image is silent.
 */
function isUrlLink(link: Node): boolean {
  const children = childrenOf(link);
  if (!children.every((child) => child.nodeType === 3)) return false;
  const label = children
    .map((child) => child.nodeValue ?? "")
    .join("")
    .trim();
  return !label || URL_LIKE.test(label);
}

/**
 * The spoken text of an inline run, such as a link or a table cell. Iterative, so deeply nested
 * markup can't exhaust the call stack. Markdown turns URLs into links, but a URL written out in
 * raw HTML stays text and is read aloud as written.
 */
function inlineText(nodes: Node[]): string {
  let text = "";
  // A string on the stack is text to append: the space that closes a block element.
  const stack: (Node | string)[] = nodes.toReversed();
  while (stack.length) {
    const node = stack.pop()!;
    if (typeof node === "string" || node.nodeType === 3) {
      text += typeof node === "string" ? node : (node.nodeValue ?? "");
      continue;
    }
    if (node.nodeType !== 1) continue; // comments
    const tag = tagOf(node);
    if (SILENT_TAGS.has(tag)) continue;
    if (tag === "A" && isUrlLink(node)) text += "a link";
    else if (tag === "BR") text += "\n";
    else {
      // Blocks in a run, such as paragraphs in a table cell, stay separate words.
      if (BLOCK_TAGS.has(tag)) {
        text += " ";
        stack.push(" ");
      }
      for (const child of childrenForStack(node)) stack.push(child);
    }
  }
  return text;
}

/**
 * The article's speech, built from one DOM. The Markdown is rendered to HTML once and parsed once,
 * so raw HTML in the article is read like the rest of it, and every text node is judged by the
 * element it sits in: text inside a script, style or code block is never spoken, wherever marked
 * split its HTML block. Text is decoded once by the parser and never parsed again, so an escaped
 * "&lt;div&gt;" is read as "<div>". See
 * docs/solutions/architecture-patterns/read-aloud-cannot-speak-raw-html-one-token-at-a-time.md.
 */
function speakBlocks(markdown: string): string[] {
  const html = renderWithoutFootnotes(markdown);
  const { document } = parseHTML(`<!doctype html><html><head></head><body>${html}</body></html>`);
  // Walked from the document itself, not its body: a stray </body> or </html> in the article
  // moves the rest of it outside the body, beside it or after <html>. The empty <head> is silent.
  const root: Node = document;

  const blocks: string[] = [];
  let current = "";
  const flush = () => {
    const block = current.replace(/[ \t]+/g, " ").trim();
    if (block) blocks.push(block);
    current = "";
  };

  // Iterative, so deeply nested markup can't exhaust the call stack. A block element is pushed
  // twice: entering it ends the block before it, and the "end" entry ends its own.
  const stack: ({ node: Node } | { end: true })[] = childrenForStack(root).map((node) => ({ node }));
  while (stack.length) {
    const entry = stack.pop()!;
    if (!("node" in entry)) {
      flush();
      continue;
    }
    const { node } = entry;
    if (node.nodeType !== 1) {
      if (node.nodeType === 3) current += inlineText([node]);
      continue;
    }
    const tag = tagOf(node);
    if (SILENT_TAGS.has(tag)) continue;
    // Any other link falls through to the last branch and is read as its contents, so paragraphs
    // and table rows a link wraps stay apart.
    if ((tag === "A" && isUrlLink(node)) || tag === "BR" || tag === "CODE") {
      current += inlineText([node]);
    } else if (tag === "TR") {
      flush();
      const cells = Array.from((node as Element).children).filter((cell) => /^T[DH]$/.test(tagOf(cell)));
      current = cells
        .map((cell) =>
          inlineText(childrenOf(cell))
            .replace(/[ \t]+/g, " ")
            .trim(),
        )
        .join(", ");
      flush();
    } else {
      if (BLOCK_TAGS.has(tag)) {
        flush();
        stack.push({ end: true });
      }
      for (const child of childrenForStack(node)) stack.push({ node: child });
    }
  }
  flush();
  return blocks;
}

/**
 * Whether `ps -axo command=` output shows Say speaking. Say exposes no status, so this matches
 * the two processes it speaks through, as its own Stop command does: the `say` binary for system
 * voices, and an osascript host running its `mac-speech.js --speak` for Siri voices.
 */
export function isSayRunning(psOutput: string): boolean {
  return psOutput.split("\n").some((line) => {
    const command = line.trim();
    return (
      /^(?:\/usr\/bin\/)?say(?:\s|$)/.test(command) ||
      /^\/usr\/bin\/osascript -l JavaScript .*\/mac-speech\.js --speak$/.test(command)
    );
  });
}
