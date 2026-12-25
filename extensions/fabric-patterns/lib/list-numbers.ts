// An answer's numbered lists, shown with the numbers the model wrote. For the screen only: copied and saved
// answers never go through here. Pure, so Result and Fabric History show the same Markdown.

const FENCE_OPEN = /^(`{3,}|~{3,})(.*)/;
const FENCE_CLOSE = /^\s*(`{3,}|~{3,})\s*$/;
/** A list marker with its number and delimiter when numbered. Only a space or tab may follow, never a wide space. */
const MARKER = /^(?:[-*+]|(\d{1,9})([.)]))([ \t]+|\s*$)/;
const HEADING_OR_RULE = /^(?:#{1,6}(?:\s|$)|([-*_])(?:\s*\1){2,}\s*$)/;
/** Right under a paragraph this makes it a heading; anywhere else it's text. */
const UNDERLINE = /^(?:=+|-+)\s*$/;

interface Item {
  line: number;
  /** Where its "." or ")" sits in the line. */
  at: number;
  number: number;
  delimiter: string;
  /** Straight after prose, where Markdown reads a number other than 1 as more of the sentence. */
  afterProse: boolean;
}

/** The column `text` ends at; a tab runs to the next multiple of four, as Markdown counts it. */
function widthOf(text: string): number {
  let n = 0;
  for (const c of text) n += c === "\t" ? 4 - (n % 4) : 1;
  return n;
}

/**
 * Straight after prose, whether the number at `line` is a list's: the next line no deeper is numbered one up or
 * down from it, or numbered at all after prose ending in a colon. Else it's a wrapped sentence ("2024. Then…"), as
 * Markdown has it (ISC-142.11).
 */
function startsList(lines: string[], line: number): boolean {
  const read = (k: number) => /^([ \t]*)(?:(\d{1,9})[.)][ \t])?/.exec(lines[k])!;
  const [, indent, number] = read(line);
  for (let k = line + 1; k < lines.length; k++) {
    const [, at, next] = read(k);
    if (!lines[k].trim() || widthOf(at) > widthOf(indent)) continue;
    if (!next) return false;
    return Math.abs(Number(next) - Number(number)) === 1 || /[:：][\p{P}\p{S}\s]*$/u.test(lines[line - 1]);
  }
  return false;
}

/** The numbered lists in `lines`, read the way Markdown reads them: by which item holds each line, never in code. */
function numberedLists(lines: string[]): Item[][] {
  const lists: Item[][] = [];
  /** What holds the current line, outermost first: the column its content starts at, and its numbered list so far. */
  const holders: { content: number; list?: Item[] }[] = [{ content: 0 }];
  let fence: { run: string; content: number } | undefined;
  /** How deep the paragraph that the next line could continue sits; Infinity in a quote, deeper than any list. */
  let prose: number | undefined;

  lines.forEach((text, line) => {
    if (!text.trim()) {
      prose = undefined;
      return;
    }
    let at = /^[ \t]*/.exec(text)![0].length;
    let column = widthOf(text.slice(0, at));
    if (fence) {
      const run = FENCE_CLOSE.exec(text)?.[1];
      // Four columns past what holds the fence is the block's own text, such as a fence in a quoted sample.
      const closes = run && run[0] === fence.run[0] && run.length >= fence.run.length && column < fence.content + 4;
      // A line outside the item that holds the fence ends the fence with the item.
      const outside = column < fence.content;
      if (closes || outside) fence = undefined;
      if (!outside) return;
    }
    let depth = holders.length - 1;
    while (column < holders[depth].content) depth--;
    for (;;) {
      const rest = text.slice(at);
      // Four columns in is code, or more of the paragraph above it.
      const deep = column >= holders[depth].content + 4;
      const opens = deep ? null : FENCE_OPEN.exec(rest);
      const afterProse = prose === depth;
      const breaks = HEADING_OR_RULE.test(rest) || (afterProse && UNDERLINE.test(rest));
      const found = deep || breaks ? null : MARKER.exec(rest);
      // Under prose, a bare "5." is more of the sentence, and so is a number that starts no list.
      const wrapped =
        found &&
        afterProse &&
        (found[0].trimEnd() === rest.trimEnd() || (Number(found[1] ?? 1) !== 1 && !startsList(lines, line)));
      const marker = wrapped ? null : found;
      // A backtick fence has no backtick after its run; "```a```" is inline code.
      if (opens && !(opens[1][0] === "`" && opens[2].includes("`"))) {
        holders.length = depth + 1;
        holders[depth].list = undefined;
        fence = { run: opens[1], content: holders[depth].content };
        prose = undefined;
        return;
      }
      if (!marker) {
        const quote = !deep && rest.startsWith(">");
        const plain = !deep && !breaks && !quote;
        if (prose !== undefined && (plain || deep)) return;
        holders.length = depth + 1;
        holders[depth].list = undefined;
        // A quote's bare ">", heading, rule or fence leaves no paragraph open.
        const quoted = rest.replace(/^(?:>[ \t]*)+/, "");
        const open = quoted.trim() && !HEADING_OR_RULE.test(quoted) && !FENCE_OPEN.test(quoted);
        prose = quote ? (open ? Infinity : undefined) : plain ? depth : undefined;
        return;
      }
      holders.length = depth + 1;
      const holder = holders[depth];
      const end = column + widthOf(marker[0].trimEnd());
      if (marker[1]) {
        if (!holder.list) lists.push((holder.list = []));
        const number = Number(marker[1]);
        holder.list.push({ line, at: at + marker[1].length, number, delimiter: marker[2], afterProse });
      } else holder.list = undefined;
      prose = undefined;
      at += marker[0].length;
      const next = widthOf(text.slice(0, at));
      const empty = at >= text.trimEnd().length;
      holders.push({ content: empty || next - end > 4 ? end + 1 : next });
      depth++;
      column = next;
      if (empty) return;
    }
  });
  return lists;
}

/**
 * An answer's numbered lists as written (ISC-142.6). Markdown takes only a list's first number and counts up from
 * it, so a countdown "5. 4. 3." shows as 5, 6, 7 in Raycast. But a new delimiter starts a new list, and Raycast
 * shows "4)" as "4.": where a number isn't the one before it plus one, its item swaps "." for ")" or back, and
 * keeps its own number and everything under it. A list numbered all 1s is Markdown's shorthand for 1, 2, 3 and
 * stays (ISC-142.18). No word, indent, or fenced or indented code changes (ISC-142.14). A list
 * inside a quote is left to Markdown.
 */
export function keepListNumbers(md: string): string {
  const lines = md.split("\n");
  const apart = new Set<number>();
  for (const items of numberedLists(lines)) {
    if (items[0].afterProse && items[0].number !== 1) apart.add(items[0].line);
    if (items.every((i) => i.number === 1)) continue;
    let shown = items[0].delimiter;
    items.forEach((item, k) => {
      if (k && item.number !== items[k - 1].number + 1) shown = shown === "." ? ")" : ".";
      const text = lines[item.line];
      lines[item.line] = text.slice(0, item.at) + shown + text.slice(item.at + 1);
    });
  }
  return lines.map((text, k) => (apart.has(k) ? `\n${text}` : text)).join("\n");
}
