import type { MarkdownIt } from "markdown-it";

const maxLength = 16_384;

function closingDelimiter(source: string, from: number, close: string, end: number) {
  const limit = Math.min(end, from + maxLength);
  for (let i = from; i <= limit - close.length; i++) {
    if (source.startsWith(close, i)) return i;
    if (source[i] === "\\") i++;
  }
  return -1;
}

export function registerMath(markdown: MarkdownIt) {
  // Markdown would otherwise interpret a line containing only "=" as a heading underline.
  markdown.block.ruler.before(
    "fence",
    "math_block",
    (state, start, end, silent) => {
      const first = state.bMarks[start] + state.tShift[start];
      const open = state.src.slice(first, first + 2);
      if (open !== "\\[" && open !== "$$") return false;
      const close = open === "$$" ? "$$" : "\\]";
      for (let line = start; line < end && state.eMarks[line] - first <= maxLength; line++) {
        if (state.isEmpty(line) || state.sCount[line] < state.blkIndent) break;
        const from = line === start ? first + 2 : state.bMarks[line] + state.tShift[line];
        const pos = closingDelimiter(state.src, from, close, state.eMarks[line]);
        if (pos < 0) continue;
        if (silent) return true;
        state.line = line + 1;
        const token = state.push("inline", "", 0);
        token.children = [];
        token.map = [start, state.line];
        token.content = state.getLines(start, state.line, state.blkIndent, false).trim();
        return true;
      }
      return false;
    },
    { alt: ["paragraph"] },
  );

  markdown.inline.ruler.before("escape", "math_inline", (state, silent) => {
    const { src, pos, posMax } = state;
    if (src[pos] !== "\\" && src[pos] !== "$") return false;
    const pair = src.slice(pos, pos + 2);
    let close: string;
    if (pair === "\\(") close = "\\)";
    else if (pair === "\\[") close = "\\]";
    else if (pair === "$$") close = "$$";
    else if (src[pos] === "$" && !/\s/.test(src[pos + 1])) close = "$";
    else return false;
    const from = pos + close.length;
    const end = closingDelimiter(src, from, close, posMax);
    if (end <= from) return false;
    // Prices such as "$5 and $10" should stay in the surrounding text.
    if (close === "$" && (/\s/.test(src[end - 1]) || /\d/.test(src[end + 1]) || src.slice(from, end).includes("\n")))
      return false;
    state.pos = end + close.length;
    if (!silent) state.push("math_inline", "", 0).content = src.slice(pos, state.pos);
    return true;
  });
}

export async function renderMath(content: string, markdown: MarkdownIt) {
  const displayMode = content.startsWith("\\[") || content.startsWith("$$");
  const length = displayMode || content.startsWith("\\(") ? 2 : 1;
  const { renderToString } = await import("katex");
  let html: string;
  try {
    html = renderToString(content.slice(length, -length).trim(), {
      output: "mathml",
      displayMode,
      strict: "ignore",
      trust: false,
      maxExpand: 500,
      maxSize: 20,
    });
  } catch {
    html = '<code class="math-source">' + markdown.utils.escapeHtml(content) + "</code>";
  }
  return displayMode ? '<span class="equation">' + html + "</span>" : html;
}
