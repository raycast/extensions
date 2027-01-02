import { decode as decodeHtmlEntities } from "html-entities";
import { ExecutionResult } from "../types";

export type MarkdownToolMode =
  "mdToHtml" | "htmlToMd" | "stripMarkdown" | "extractLinks" | "extractCodeBlocks" | "generateToc";

export interface MarkdownToolOptions {
  maxDepth?: number;
  codeLanguage?: string;
  stripFences?: boolean;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeHtmlAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function normalizeEol(input: string): string {
  return input.replace(/\r\n?/g, "\n");
}

function createPlaceholderStore(prefix: string) {
  const values: string[] = [];
  return {
    put(value: string): string {
      const id = values.length;
      values.push(value);
      return `\u0000${prefix}_${id}\u0000`;
    },
    restore(text: string): string {
      const re = new RegExp(`\\u0000${prefix}_(\\d+)\\u0000`, "g");
      let current = text;
      // Iterate in case placeholders contain nested placeholders
      for (let pass = 0; pass < 5; pass += 1) {
        const next = current.replace(re, (_, idx) => values[Number(idx)] ?? "");
        if (next === current) {
          break;
        }
        current = next;
      }
      return current;
    },
  };
}

function findMatchingParen(text: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "\\" && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (ch === "(") {
      depth += 1;
    } else if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

function parseLinkDestination(rawInner: string): { url: string; title?: string } {
  const trimmed = rawInner.trim();
  if (trimmed.startsWith("<")) {
    const end = trimmed.indexOf(">");
    if (end !== -1) {
      const url = trimmed.slice(1, end);
      const rest = trimmed.slice(end + 1).trim();
      const titleMatch = /^(?:"([^"]*)"|'([^']*)')$/.exec(rest);
      return { url, title: titleMatch ? (titleMatch[1] ?? titleMatch[2]) : undefined };
    }
  }
  const titleMatch = /^(\S+?)(?:\s+(?:"([^"]*)"|'([^']*)'))?$/.exec(trimmed);
  if (titleMatch) {
    return { url: titleMatch[1], title: titleMatch[2] ?? titleMatch[3] };
  }
  return { url: trimmed };
}

interface LinkMatch {
  start: number;
  end: number;
  isImage: boolean;
  label: string;
  url: string;
  title?: string;
}

function findInlineLinks(line: string): LinkMatch[] {
  const matches: LinkMatch[] = [];
  let i = 0;

  while (i < line.length) {
    const isImage = line[i] === "!" && i + 1 < line.length && line[i + 1] === "[";
    if (isImage || line[i] === "[") {
      const labelStart = isImage ? i + 2 : i + 1;
      let bracketDepth = 1;
      let j = labelStart;
      while (j < line.length && bracketDepth > 0) {
        if (line[j] === "\\" && j + 1 < line.length) {
          j += 2;
          continue;
        }
        if (line[j] === "[") {
          bracketDepth += 1;
        } else if (line[j] === "]") {
          bracketDepth -= 1;
        }
        j += 1;
      }

      if (bracketDepth === 0 && j < line.length && line[j] === "(") {
        const closeParen = findMatchingParen(line, j);
        if (closeParen !== -1) {
          const label = line.slice(labelStart, j - 1);
          const rawDest = line.slice(j + 1, closeParen);
          const { url, title } = parseLinkDestination(rawDest);
          matches.push({ start: i, end: closeParen + 1, isImage, label, url, title });
          i = closeParen + 1;
          continue;
        }
      }
    }
    i += 1;
  }

  return matches;
}

function renderInlineMarkdown(text: string): string {
  const store = createPlaceholderStore("MDINL");

  // 1. Protect inline code spans (supports multi-backtick spans)
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "`") {
      let tickLen = 0;
      while (i + tickLen < text.length && text[i + tickLen] === "`") {
        tickLen += 1;
      }
      const fence = "`".repeat(tickLen);
      const closeIdx = text.indexOf(fence, i + tickLen);
      if (closeIdx !== -1) {
        let code = text.slice(i + tickLen, closeIdx);
        if (code.length >= 2 && code.startsWith(" ") && code.endsWith(" ") && code.trim() !== "") {
          code = code.slice(1, -1);
        }
        out += store.put(`<code>${escapeHtml(code)}</code>`);
        i = closeIdx + tickLen;
        continue;
      }
    }
    out += text[i];
    i += 1;
  }

  // 2. Protect images and inline links
  const linkMatches = findInlineLinks(out);
  if (linkMatches.length > 0) {
    let rebuilt = "";
    let cursor = 0;
    for (const m of linkMatches) {
      rebuilt += out.slice(cursor, m.start);
      const titleAttr = m.title ? ` title="${escapeHtmlAttr(m.title)}"` : "";
      if (m.isImage) {
        rebuilt += store.put(`<img src="${escapeHtmlAttr(m.url)}" alt="${escapeHtmlAttr(m.label)}"${titleAttr}>`);
      } else {
        const renderedLabel = renderInlineMarkdown(m.label);
        rebuilt += store.put(`<a href="${escapeHtmlAttr(m.url)}"${titleAttr}>${renderedLabel}</a>`);
      }
      cursor = m.end;
    }
    rebuilt += out.slice(cursor);
    out = rebuilt;
  }

  // 3. Escape remaining raw HTML special characters outside placeholders
  out = escapeHtml(out);

  // 4. Handle backslash escapes for markdown punctuation
  out = out.replace(/\\([\\`*_{}[\]()#+\-.!~|])/g, "$1");

  // 5. Strikethrough
  out = out.replace(/~~(?=\S)(.+?)(?<=\S)~~/g, "<del>$1</del>");

  // 6. Bold + italic
  out = out.replace(/\*\*\*(?=\S)(.+?)(?<=\S)\*\*\*/g, "<strong><em>$1</em></strong>");
  out = out.replace(/(?<![\w])___(?=\S)(.+?)(?<=\S)___(?![\w])/g, "<strong><em>$1</em></strong>");

  // 7. Bold
  out = out.replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(?<![\w])__(?=\S)(.+?)(?<=\S)__(?![\w])/g, "<strong>$1</strong>");

  // 8. Italic (avoid matching snake_case mid-word underscores)
  out = out.replace(/(?<!\*)\*(?=\S)([^*\n]+?)(?<=\S)\*(?!\*)/g, "<em>$1</em>");
  out = out.replace(/(?<![\w])_(?=\S)([^_\n]+?)(?<=\S)_(?![\w])/g, "<em>$1</em>");

  return store.restore(out);
}

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/;
const HR_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const ATX_HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+[ \t]*)?$/;
const BLOCKQUOTE_RE = /^ {0,3}> ?/;
const TABLE_SEP_RE = /^ {0,3}\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)*\|?[ \t]*$/;
const UL_ITEM_RE = /^([ \t]*)([-*+])[ \t]+(.*)$/;
const OL_ITEM_RE = /^([ \t]*)(\d+)\.[ \t]+(.*)$/;

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) {
    trimmed = trimmed.slice(0, -1);
  }
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === "\\" && i + 1 < trimmed.length && trimmed[i + 1] === "|") {
      current += "|";
      i += 1;
      continue;
    }
    if (trimmed[i] === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += trimmed[i];
  }
  cells.push(current.trim());
  return cells;
}

function parseTableAlignments(sepLine: string): Array<"left" | "center" | "right" | undefined> {
  return splitTableRow(sepLine).map((cell) => {
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    if (left && right) {
      return "center";
    }
    if (right) {
      return "right";
    }
    if (left) {
      return "left";
    }
    return undefined;
  });
}

function isBlockStart(lines: string[], idx: number): boolean {
  const line = lines[idx];
  if (
    FENCE_OPEN_RE.test(line) ||
    ATX_HEADING_RE.test(line) ||
    HR_RE.test(line) ||
    BLOCKQUOTE_RE.test(line) ||
    UL_ITEM_RE.test(line) ||
    OL_ITEM_RE.test(line)
  ) {
    return true;
  }
  if (line.includes("|") && idx + 1 < lines.length && TABLE_SEP_RE.test(lines[idx + 1])) {
    return true;
  }
  return false;
}

function indentWidth(raw: string): number {
  let width = 0;
  for (const ch of raw) {
    width += ch === "\t" ? 2 : 1;
  }
  return width;
}

function parseListBlock(lines: string[], startIndex: number): { html: string; nextIndex: number } {
  const firstUl = UL_ITEM_RE.exec(lines[startIndex]);
  const firstOl = OL_ITEM_RE.exec(lines[startIndex]);
  const isOrdered = Boolean(firstOl);
  const baseIndent = indentWidth((firstOl ?? firstUl)![1]);
  const startNum = firstOl ? Number(firstOl[2]) : 1;
  const tag = isOrdered ? "ol" : "ul";
  const openTag = isOrdered && startNum !== 1 ? `<ol start="${startNum}">` : `<${tag}>`;

  const items: string[] = [];
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      break;
    }

    const match = isOrdered ? OL_ITEM_RE.exec(line) : UL_ITEM_RE.exec(line);
    if (!match) {
      break;
    }
    const level = indentWidth(match[1]);
    if (level < baseIndent) {
      break;
    }
    if (level > baseIndent) {
      // Nested list belongs to previous item
      const nested = parseListBlock(lines, i);
      if (items.length > 0) {
        items[items.length - 1] += `\n${nested.html}`;
      } else {
        items.push(nested.html);
      }
      i = nested.nextIndex;
      continue;
    }

    let content = match[3];
    // GFM task list item checkbox
    const taskMatch = /^\[([ xX])\][ \t]+(.*)$/.exec(content);
    if (taskMatch) {
      const checked = taskMatch[1].toLowerCase() === "x" ? " checked" : "";
      content = `<input type="checkbox"${checked} disabled> ${renderInlineMarkdown(taskMatch[2])}`;
    } else {
      content = renderInlineMarkdown(content);
    }

    items.push(content);
    i += 1;

    // Consume immediately nested sub-list lines (any type)
    if (i < lines.length) {
      const nextMatch = UL_ITEM_RE.exec(lines[i]) ?? OL_ITEM_RE.exec(lines[i]);
      if (nextMatch && indentWidth(nextMatch[1]) > baseIndent) {
        const nested = parseListBlock(lines, i);
        items[items.length - 1] += `\n${nested.html}`;
        i = nested.nextIndex;
      }
    }
  }

  const body = items.map((item) => `<li>${item}</li>`).join("\n");
  return { html: `${openTag}\n${body}\n</${tag}>`, nextIndex: i };
}

function renderMarkdownBlocks(lines: string[]): string {
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === "") {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const fenceChar = fence[0];
      const fenceLen = fence.length;
      const lang = fenceMatch[2].trim().split(/\s+/)[0] ?? "";
      const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !closeRe.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        i += 1; // skip closing fence
      }
      const classAttr = lang ? ` class="language-${escapeHtmlAttr(lang)}"` : "";
      blocks.push(`<pre><code${classAttr}>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    // ATX heading
    const headingMatch = ATX_HEADING_RE.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = (headingMatch[2] ?? "").trim();
      blocks.push(`<h${level}>${renderInlineMarkdown(text)}</h${level}>`);
      i += 1;
      continue;
    }

    // Horizontal rule
    if (HR_RE.test(line)) {
      blocks.push("<hr>");
      i += 1;
      continue;
    }

    // Blockquote
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && BLOCKQUOTE_RE.test(lines[i])) {
        quoteLines.push(lines[i].replace(BLOCKQUOTE_RE, ""));
        i += 1;
      }
      const inner = renderMarkdownBlocks(quoteLines);
      blocks.push(`<blockquote>\n${inner}\n</blockquote>`);
      continue;
    }

    // GFM table
    if (line.includes("|") && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1])) {
      const headers = splitTableRow(line);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;

      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim() !== "" && lines[i].includes("|")) {
        bodyRows.push(splitTableRow(lines[i]));
        i += 1;
      }

      const alignAttr = (col: number): string => {
        const align = alignments[col];
        return align ? ` style="text-align: ${align}"` : "";
      };

      const theadCells = headers.map((h, col) => `<th${alignAttr(col)}>${renderInlineMarkdown(h)}</th>`).join("");
      const tbodyRows = bodyRows
        .map((row) => {
          const cells = headers
            .map((_, col) => `<td${alignAttr(col)}>${renderInlineMarkdown(row[col] ?? "")}</td>`)
            .join("");
          return `<tr>${cells}</tr>`;
        })
        .join("\n");

      const tbody = tbodyRows ? `\n<tbody>\n${tbodyRows}\n</tbody>` : "";
      blocks.push(`<table>\n<thead>\n<tr>${theadCells}</tr>\n</thead>${tbody}\n</table>`);
      continue;
    }

    // Lists
    if (UL_ITEM_RE.test(line) || OL_ITEM_RE.test(line)) {
      const list = parseListBlock(lines, i);
      blocks.push(list.html);
      i = list.nextIndex;
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (i < lines.length && lines[i].trim() !== "" && !isBlockStart(lines, i)) {
      paraLines.push(lines[i]);
      i += 1;
    }
    const renderedPara = paraLines
      .map((pl) => {
        const hasHardBreak = / {2,}$/.test(pl);
        const trimmed = hasHardBreak ? pl.replace(/ {2,}$/, "") : pl;
        return hasHardBreak ? `${renderInlineMarkdown(trimmed)}<br>` : renderInlineMarkdown(trimmed);
      })
      .join("\n");
    blocks.push(`<p>${renderedPara}</p>`);
  }

  return blocks.join("\n\n");
}

function mdToHtml(input: string): ExecutionResult {
  const lines = normalizeEol(input).split("\n");
  const html = renderMarkdownBlocks(lines);
  return {
    output: html,
    message: "Converted Markdown to HTML",
  };
}

function getHtmlAttr(attrs: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = re.exec(attrs);
  if (!match) {
    return undefined;
  }
  return decodeHtmlEntities(match[1] ?? match[2] ?? match[3] ?? "");
}

function makeCodeFence(content: string): string {
  let maxRun = 0;
  for (const m of content.matchAll(/`+/g)) {
    if (m[0].length > maxRun) {
      maxRun = m[0].length;
    }
  }
  return "`".repeat(Math.max(3, maxRun + 1));
}

function convertHtmlTable(tableInner: string): string {
  const rows: { isHeader: boolean; cells: string[] }[] = [];
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  for (const rowMatch of tableInner.matchAll(rowRe)) {
    const rowHtml = rowMatch[1];
    const cells: string[] = [];
    let hasTh = false;
    const cellRe = /<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    for (const cellMatch of rowHtml.matchAll(cellRe)) {
      if (cellMatch[1].toLowerCase() === "th") {
        hasTh = true;
      }
      const cellMd = convertHtmlFragment(cellMatch[2]).replace(/\n+/g, " ").trim().replace(/\|/g, "\\|");
      cells.push(cellMd);
    }
    if (cells.length > 0) {
      rows.push({ isHeader: hasTh, cells });
    }
  }

  if (rows.length === 0) {
    return "";
  }

  const colCount = Math.max(...rows.map((r) => r.cells.length));
  const formatRow = (cells: string[]): string => {
    const padded = Array.from({ length: colCount }, (_, idx) => cells[idx] ?? "");
    return `| ${padded.join(" | ")} |`;
  };

  const header = rows[0];
  const sep = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;
  const body = rows.slice(1).map((r) => formatRow(r.cells));
  return `\n\n${[formatRow(header.cells), sep, ...body].join("\n")}\n\n`;
}

function replaceOutermostLists(html: string, onList: (inner: string, ordered: boolean) => string): string {
  const lower = html.toLowerCase();
  let result = "";
  let i = 0;

  while (i < html.length) {
    const nextUl = lower.indexOf("<ul", i);
    const nextOl = lower.indexOf("<ol", i);
    let openStart = -1;
    let tag = "";

    if (nextUl !== -1 && (nextOl === -1 || nextUl < nextOl)) {
      openStart = nextUl;
      tag = "ul";
    } else if (nextOl !== -1) {
      openStart = nextOl;
      tag = "ol";
    }

    if (openStart === -1) {
      result += html.slice(i);
      break;
    }

    const afterTag = html[openStart + 3];
    if (afterTag !== ">" && afterTag !== " " && afterTag !== "\t" && afterTag !== "\n") {
      result += html.slice(i, openStart + 3);
      i = openStart + 3;
      continue;
    }

    const openEnd = html.indexOf(">", openStart);
    if (openEnd === -1) {
      result += html.slice(i);
      break;
    }

    // Match balanced nested <ul>/<ol> tags
    let depth = 1;
    let cursor = openEnd + 1;
    let closeStart = -1;
    let closeEnd = -1;
    while (cursor < html.length && depth > 0) {
      const m = /<(\/?)(ul|ol)(?=[\s>/])/gi;
      m.lastIndex = cursor;
      const match = m.exec(html);
      if (!match) {
        break;
      }
      if (match[1] === "/") {
        depth -= 1;
        if (depth === 0) {
          closeStart = match.index;
          const gt = html.indexOf(">", match.index);
          closeEnd = gt === -1 ? html.length : gt + 1;
          break;
        }
      } else {
        depth += 1;
      }
      cursor = match.index + match[0].length;
    }

    if (closeStart === -1) {
      result += html.slice(i, openEnd + 1);
      i = openEnd + 1;
      continue;
    }

    result += html.slice(i, openStart);
    const inner = html.slice(openEnd + 1, closeStart);
    result += onList(inner, tag === "ol");
    i = closeEnd;
  }

  return result;
}

function convertHtmlList(listHtml: string, ordered: boolean, depth = 0): string {
  const indent = "  ".repeat(depth);
  const items: string[] = [];
  let itemNum = 1;

  // Parse direct <li> elements cleanly respecting nested lists
  let i = 0;
  const lower = listHtml.toLowerCase();
  while (i < listHtml.length) {
    const liOpen = lower.indexOf("<li", i);
    if (liOpen === -1) {
      break;
    }
    const afterLi = listHtml[liOpen + 3];
    if (afterLi !== ">" && afterLi !== " " && afterLi !== "\t" && afterLi !== "\n") {
      i = liOpen + 3;
      continue;
    }
    const openEnd = listHtml.indexOf(">", liOpen);
    if (openEnd === -1) {
      break;
    }
    let depthCount = 1;
    let cursor = openEnd + 1;
    let closeStart = -1;
    while (cursor < listHtml.length && depthCount > 0) {
      const nextOpen = lower.indexOf("<li", cursor);
      const nextClose = lower.indexOf("</li>", cursor);
      if (nextClose === -1) {
        break;
      }
      if (nextOpen !== -1 && nextOpen < nextClose) {
        const ch = listHtml[nextOpen + 3];
        if (ch === ">" || ch === " " || ch === "\t" || ch === "\n") {
          depthCount += 1;
        }
        cursor = nextOpen + 3;
      } else {
        depthCount -= 1;
        if (depthCount === 0) {
          closeStart = nextClose;
          break;
        }
        cursor = nextClose + 5;
      }
    }

    const innerEnd = closeStart !== -1 ? closeStart : listHtml.length;
    const itemInner = listHtml.slice(openEnd + 1, innerEnd);
    const nestedParts: string[] = [];

    let cleanedItem = replaceOutermostLists(itemInner, (inner, isOrdered) => {
      nestedParts.push(convertHtmlList(inner, isOrdered, depth + 1));
      return "";
    });

    cleanedItem = convertHtmlFragment(cleanedItem).replace(/\n+/g, " ").trim();
    const bullet = ordered ? `${itemNum}. ` : "- ";
    itemNum += 1;
    let line = `${indent}${bullet}${cleanedItem}`;
    if (nestedParts.length > 0) {
      line += `\n${nestedParts.join("\n")}`;
    }
    items.push(line);
    i = closeStart !== -1 ? closeStart + 5 : listHtml.length;
  }

  return items.join("\n");
}

function convertHtmlFragment(input: string): string {
  const store = createPlaceholderStore("HTMLMD");
  let out = normalizeEol(input);

  // Strip comments, scripts, styles
  out = out.replace(/<!--[\s\S]*?-->/g, "");
  out = out.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "");

  // Protect <pre><code>...</code></pre> and <pre>...</pre>
  out = out.replace(
    /<pre\b[^>]*>\s*<code\b([^>]*)>([\s\S]*?)<\/code>\s*<\/pre>/gi,
    (_, attrs: string, rawCode: string) => {
      const className = getHtmlAttr(attrs, "class") ?? "";
      const langMatch = /(?:language|lang)-([A-Za-z0-9_+-]+)/i.exec(className);
      const lang = langMatch ? langMatch[1] : "";
      const code = decodeHtmlEntities(rawCode);
      const fence = makeCodeFence(code);
      return `\n\n${store.put(`${fence}${lang}\n${code}\n${fence}`)}\n\n`;
    },
  );
  out = out.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_, rawCode: string) => {
    const code = decodeHtmlEntities(rawCode.replace(/<[^>]+>/g, ""));
    const fence = makeCodeFence(code);
    return `\n\n${store.put(`${fence}\n${code}\n${fence}`)}\n\n`;
  });

  // Protect inline <code>...</code>
  out = out.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, rawCode: string) => {
    const code = decodeHtmlEntities(rawCode);
    const maxTick = Math.max(0, ...Array.from(code.matchAll(/`+/g), (m) => m[0].length));
    const fence = "`".repeat(maxTick + 1);
    const pad = code.startsWith("`") || code.endsWith("`") ? " " : "";
    return store.put(`${fence}${pad}${code}${pad}${fence}`);
  });

  // Tables
  out = out.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_, inner: string) => convertHtmlTable(inner));

  // Blockquotes (handle iteratively from inner to outer)
  for (let pass = 0; pass < 5; pass += 1) {
    const next = out.replace(
      /<blockquote\b[^>]*>((?:(?!<blockquote\b)[\s\S])*?)<\/blockquote>/gi,
      (_, inner: string) => {
        const md = convertHtmlFragment(inner).trim();
        const quoted = md
          .split("\n")
          .map((line) => (line === "" ? ">" : `> ${line}`))
          .join("\n");
        return `\n\n${store.put(quoted)}\n\n`;
      },
    );
    if (next === out) {
      break;
    }
    out = next;
  }

  // Lists (outermost balanced <ul>/<ol>, recursively indenting nested lists)
  out = replaceOutermostLists(out, (inner, isOrdered) => {
    const md = convertHtmlList(inner, isOrdered, 0);
    return `\n\n${store.put(md)}\n\n`;
  });

  // Headings
  out = out.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level: string, inner: string) => {
    const text = convertHtmlFragment(inner).replace(/\n+/g, " ").trim();
    return `\n\n${"#".repeat(Number(level))} ${text}\n\n`;
  });

  // Horizontal rules & line breaks
  out = out.replace(/<hr\b[^>]*\/?>/gi, "\n\n---\n\n");
  out = out.replace(/<br\b[^>]*\/?>/gi, "\n");

  // Images
  out = out.replace(/<img\b([^>]*?)\/?>/gi, (_, attrs: string) => {
    const src = getHtmlAttr(attrs, "src") ?? "";
    const alt = getHtmlAttr(attrs, "alt") ?? "";
    const title = getHtmlAttr(attrs, "title");
    const titlePart = title ? ` "${title}"` : "";
    return store.put(`![${alt}](${src}${titlePart})`);
  });

  // Links
  out = out.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_, attrs: string, inner: string) => {
    const href = getHtmlAttr(attrs, "href") ?? "";
    const title = getHtmlAttr(attrs, "title");
    const text = convertHtmlFragment(inner).trim();
    if (!href) {
      return text;
    }
    const titlePart = title ? ` "${title}"` : "";
    return store.put(`[${text}](${href}${titlePart})`);
  });

  // Inline formatting
  out = out.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner: string) => `**${inner}**`);
  out = out.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner: string) => `*${inner}*`);
  out = out.replace(/<(del|s|strike)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner: string) => `~~${inner}~~`);

  // Paragraphs & block divs
  out = out.replace(/<\/?(?:p|div|section|article|header|footer|main|nav)\b[^>]*>/gi, "\n\n");

  // Strip remaining HTML tags
  out = out.replace(/<[^>]+>/g, "");

  // Decode HTML entities BEFORE restoring code/link placeholders
  out = decodeHtmlEntities(out);

  // Restore protected blocks
  out = store.restore(out);

  // Normalize whitespace & blank lines
  out = out
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return out;
}

function htmlToMd(input: string): ExecutionResult {
  return {
    output: convertHtmlFragment(input),
    message: "Converted HTML to Markdown",
  };
}

function stripInlineMarkdown(line: string): string {
  let out = line;

  // Images: ![alt](url) -> alt
  const links = findInlineLinks(out);
  if (links.length > 0) {
    let rebuilt = "";
    let cursor = 0;
    for (const m of links) {
      rebuilt += out.slice(cursor, m.start);
      rebuilt += stripInlineMarkdown(m.label);
      cursor = m.end;
    }
    rebuilt += out.slice(cursor);
    out = rebuilt;
  }

  // Reference links: [label][ref] -> label
  out = out.replace(/!?\[([^\]]+)\]\[[^\]]*\]/g, "$1");

  // Inline code spans (keep content, strip backticks; supports multi-backtick spans)
  {
    let rebuilt = "";
    let i = 0;
    while (i < out.length) {
      if (out[i] === "`") {
        let tickLen = 0;
        while (i + tickLen < out.length && out[i + tickLen] === "`") {
          tickLen += 1;
        }
        const fence = "`".repeat(tickLen);
        const closeIdx = out.indexOf(fence, i + tickLen);
        if (closeIdx !== -1) {
          let code = out.slice(i + tickLen, closeIdx);
          if (code.length >= 2 && code.startsWith(" ") && code.endsWith(" ") && code.trim() !== "") {
            code = code.slice(1, -1);
          }
          rebuilt += code;
          i = closeIdx + tickLen;
          continue;
        }
      }
      rebuilt += out[i];
      i += 1;
    }
    out = rebuilt;
  }

  // Bold/italic/strikethrough
  out = out.replace(/~~(?=\S)(.+?)(?<=\S)~~/g, "$1");
  out = out.replace(/\*\*\*(?=\S)(.+?)(?<=\S)\*\*\*/g, "$1");
  out = out.replace(/(?<![\w])___(?=\S)(.+?)(?<=\S)___(?![\w])/g, "$1");
  out = out.replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, "$1");
  out = out.replace(/(?<![\w])__(?=\S)(.+?)(?<=\S)__(?![\w])/g, "$1");
  out = out.replace(/(?<!\*)\*(?=\S)([^*\n]+?)(?<=\S)\*(?!\*)/g, "$1");
  out = out.replace(/(?<![\w])_(?=\S)([^_\n]+?)(?<=\S)_(?![\w])/g, "$1");

  // Unescape markdown punctuation
  out = out.replace(/\\([\\`*_{}[\]()#+\-.!~|])/g, "$1");

  return out;
}

function stripMarkdown(input: string): ExecutionResult {
  const lines = normalizeEol(input).split("\n");
  const outLines: string[] = [];
  let activeFenceChar: string | null = null;
  let activeFenceLen = 0;

  for (const line of lines) {
    if (activeFenceChar !== null) {
      const closeRe = new RegExp(`^ {0,3}${activeFenceChar}{${activeFenceLen},}[ \\t]*$`);
      if (closeRe.test(line)) {
        activeFenceChar = null;
        activeFenceLen = 0;
        continue;
      }
      outLines.push(line);
      continue;
    }

    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      activeFenceChar = fenceMatch[1][0];
      activeFenceLen = fenceMatch[1].length;
      continue;
    }

    // Skip reference link definitions
    if (/^ {0,3}\[[^\]]+\]:\s*\S+/.test(line)) {
      continue;
    }

    // Skip table separator rows and horizontal rules
    if (TABLE_SEP_RE.test(line) || HR_RE.test(line)) {
      continue;
    }

    let cleaned = line;

    // Blockquotes (strip repeatedly for nested quotes)
    while (BLOCKQUOTE_RE.test(cleaned)) {
      cleaned = cleaned.replace(BLOCKQUOTE_RE, "");
    }

    // Headings
    const headingMatch = ATX_HEADING_RE.exec(cleaned);
    if (headingMatch) {
      cleaned = (headingMatch[2] ?? "").trim();
    }

    // Lists & task checkboxes
    cleaned = cleaned.replace(/^[ \t]*[-*+][ \t]+/, "");
    cleaned = cleaned.replace(/^[ \t]*\d+\.[ \t]+/, "");
    cleaned = cleaned.replace(/^\[[ xX]\][ \t]+/, "");

    // Table pipes
    if (cleaned.includes("|")) {
      cleaned = cleaned
        .replace(/^\s*\|\s*/, "")
        .replace(/\s*\|\s*$/, "")
        .replace(/\s*\|\s*/g, " ")
        .trim();
    }

    cleaned = stripInlineMarkdown(cleaned);
    outLines.push(cleaned);
  }

  const output = outLines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    output,
    message: "Stripped Markdown formatting",
  };
}

function trimBareUrlTrailing(url: string): string {
  let result = url;
  while (result.length > 0) {
    const last = result[result.length - 1];
    if (
      last === "." ||
      last === "," ||
      last === ";" ||
      last === ":" ||
      last === "!" ||
      last === "?" ||
      last === "'" ||
      last === '"' ||
      last === ">"
    ) {
      result = result.slice(0, -1);
      continue;
    }
    if (last === ")") {
      const opens = (result.match(/\(/g) ?? []).length;
      const closes = (result.match(/\)/g) ?? []).length;
      if (closes > opens) {
        result = result.slice(0, -1);
        continue;
      }
    }
    if (last === "]") {
      const opens = (result.match(/\[/g) ?? []).length;
      const closes = (result.match(/\]/g) ?? []).length;
      if (closes > opens) {
        result = result.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return result;
}

function extractLinks(input: string): ExecutionResult {
  const text = normalizeEol(input);
  const found: Array<{ index: number; label: string; url: string }> = [];
  const coveredRanges: Array<[number, number]> = [];

  // Reference link definitions: [ref]: url
  const refMap = new Map<string, { index: number; label: string; url: string }>();
  const refDefRe = /^ {0,3}\[([^\]]+)\]:[ \t]*<?([^\s>]+)>?(?:[ \t]+(?:"[^"]*"|'[^']*'))?[ \t]*$/gm;
  for (const m of text.matchAll(refDefRe)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const label = m[1].trim();
    const url = m[2].trim();
    refMap.set(label.toLowerCase(), { index: start, label, url });
    coveredRanges.push([start, end]);
  }

  // Inline Markdown links [text](url) (skip images ![alt](url))
  let lineOffset = 0;
  for (const line of text.split("\n")) {
    for (const m of findInlineLinks(line)) {
      if (m.isImage) {
        coveredRanges.push([lineOffset + m.start, lineOffset + m.end]);
        continue;
      }
      const start = lineOffset + m.start;
      const end = lineOffset + m.end;
      if (m.url) {
        found.push({ index: start, label: m.label.trim(), url: m.url.trim() });
      }
      coveredRanges.push([start, end]);
    }
    lineOffset += line.length + 1;
  }

  // Reference link usages [label][ref]
  const usedRefs = new Set<string>();
  const refUseRe = /(?<!!)\[([^\]]+)\]\[([^\]]*)\]/g;
  for (const m of text.matchAll(refUseRe)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const label = m[1].trim();
    const refKey = (m[2].trim() || label).toLowerCase();
    const def = refMap.get(refKey);
    if (def) {
      usedRefs.add(refKey);
      found.push({ index: start, label, url: def.url });
      coveredRanges.push([start, end]);
    }
  }

  // Include unused reference definitions so they are still extracted
  for (const [key, def] of refMap.entries()) {
    if (!usedRefs.has(key)) {
      found.push({ index: def.index, label: def.label, url: def.url });
    }
  }

  // Bare URLs not already covered by Markdown links or definitions
  const bareUrlRe = /\b(?:https?:\/\/|www\.)[^\s<>]+/gi;
  for (const m of text.matchAll(bareUrlRe)) {
    const start = m.index ?? 0;
    const rawUrl = trimBareUrlTrailing(m[0]);
    const end = start + rawUrl.length;
    const insideCovered = coveredRanges.some(([s, e]) => start >= s && end <= e);
    if (!insideCovered && rawUrl) {
      const normalized = rawUrl.toLowerCase().startsWith("www.") ? `https://${rawUrl}` : rawUrl;
      found.push({ index: start, label: "", url: normalized });
    }
  }

  found.sort((a, b) => a.index - b.index);

  // Format and deduplicate exact formatted lines
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const item of found) {
    const formatted = item.label && item.label !== item.url ? `${item.label} — ${item.url}` : item.url;
    if (!seen.has(formatted)) {
      seen.add(formatted);
      lines.push(formatted);
    }
  }

  return {
    output: lines.join("\n"),
    message: lines.length === 0 ? "No links found" : `Extracted ${lines.length} link${lines.length === 1 ? "" : "s"}`,
  };
}

function extractCodeBlocks(
  input: string,
  options: { codeLanguage?: string; stripFences?: boolean } = {},
): ExecutionResult {
  const lines = normalizeEol(input).split("\n");
  const langFilter = new Set(
    (options.codeLanguage ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  // Preserve legacy default (strip outer fences when stripFences is undefined or true);
  // keep outer fences only when explicitly set to false ("no").
  const keepFences = options.stripFences === false;
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const fenceLine = lines[i];
    const fenceMatch = FENCE_OPEN_RE.exec(fenceLine);
    if (!fenceMatch) {
      i += 1;
      continue;
    }

    const fenceChar = fenceMatch[1][0];
    const fenceLen = fenceMatch[1].length;
    const lang = (fenceMatch[2].trim().split(/\s+/)[0] ?? "").toLowerCase();
    const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
    const codeLines: string[] = [];
    i += 1;

    while (i < lines.length && !closeRe.test(lines[i])) {
      codeLines.push(lines[i]);
      i += 1;
    }
    const closeLine = i < lines.length ? lines[i] : fenceMatch[1];
    if (i < lines.length) {
      i += 1; // skip closing fence
    }

    if (langFilter.size > 0 && !langFilter.has(lang)) {
      continue;
    }

    blocks.push(keepFences ? [fenceLine, ...codeLines, closeLine].join("\n") : codeLines.join("\n"));
  }

  return {
    output: blocks.join("\n\n"),
    message:
      blocks.length === 0
        ? "No code blocks found"
        : `Extracted ${blocks.length} code block${blocks.length === 1 ? "" : "s"}`,
  };
}

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function generateToc(input: string, maxDepth = 3): ExecutionResult {
  if (!Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 6) {
    throw new Error("Max Depth must be an integer between 1 and 6.");
  }

  const lines = normalizeEol(input).split("\n");
  const headings: Array<{ level: number; text: string }> = [];
  let activeFenceChar: string | null = null;
  let activeFenceLen = 0;

  for (const line of lines) {
    if (activeFenceChar !== null) {
      const closeRe = new RegExp(`^ {0,3}${activeFenceChar}{${activeFenceLen},}[ \\t]*$`);
      if (closeRe.test(line)) {
        activeFenceChar = null;
        activeFenceLen = 0;
      }
      continue;
    }

    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      activeFenceChar = fenceMatch[1][0];
      activeFenceLen = fenceMatch[1].length;
      continue;
    }

    const headingMatch = ATX_HEADING_RE.exec(line);
    if (!headingMatch) {
      continue;
    }
    const level = headingMatch[1].length;
    if (level > maxDepth) {
      continue;
    }
    const rawText = (headingMatch[2] ?? "").trim();
    const text = stripInlineMarkdown(rawText).trim();
    if (text) {
      headings.push({ level, text });
    }
  }

  if (headings.length === 0) {
    return { output: "", message: "No headings found" };
  }

  const minLevel = Math.min(...headings.map((h) => h.level));
  const slugCounts = new Map<string, number>();

  const tocLines = headings.map(({ level, text }) => {
    const baseSlug = slugifyHeading(text) || "section";
    const count = slugCounts.get(baseSlug) ?? 0;
    slugCounts.set(baseSlug, count + 1);
    const slug = count === 0 ? baseSlug : `${baseSlug}-${count}`;
    const indent = "  ".repeat(level - minLevel);
    return `${indent}- [${text}](#${slug})`;
  });

  return {
    output: tocLines.join("\n"),
    message: `Generated TOC with ${headings.length} heading${headings.length === 1 ? "" : "s"}`,
  };
}

export function transformMarkdown(
  input: string,
  mode: MarkdownToolMode,
  options: MarkdownToolOptions = {},
): ExecutionResult {
  if (input.trim() === "") {
    return { output: "", message: "Empty input" };
  }

  switch (mode) {
    case "mdToHtml":
      return mdToHtml(input);
    case "htmlToMd":
      return htmlToMd(input);
    case "stripMarkdown":
      return stripMarkdown(input);
    case "extractLinks":
      return extractLinks(input);
    case "extractCodeBlocks":
      return extractCodeBlocks(input, {
        codeLanguage: options.codeLanguage,
        stripFences: options.stripFences,
      });
    case "generateToc":
      return generateToc(input, options.maxDepth ?? 3);
  }
}
