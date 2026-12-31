function findDestinationEnd(content: string, start: number, markdown: boolean): number {
  let depth = 0;
  let cursor = start;
  for (; cursor < content.length; cursor++) {
    const char = content.charAt(cursor);
    if (markdown && char === "\\" && /[\\()]/.test(content.charAt(cursor + 1))) {
      cursor++;
    } else if (char === "(") {
      depth++;
    } else if (char === ")") {
      if (depth === 0) break;
      depth--;
    } else if (/[\s<>[\]"]/.test(char)) {
      break;
    }
  }
  return cursor;
}

export function getTaskContentUrls(content: string): string[] {
  const urls = new Set<string>();
  const linkStart = /\[[^\]\r\n]*\]\([ \t]*|https?:\/\//gi;
  const markdownEnd = /(?:[ \t]+(?:"[^"\r\n]*"|'[^'\r\n]*'|\([^)\r\n]*\)))?[ \t]*\)/y;
  const add = (candidate: string) => {
    const parsed = URL.canParse(candidate) ? new URL(candidate) : undefined;
    if (parsed && (parsed.protocol === "http:" || parsed.protocol === "https:")) {
      urls.add(candidate);
    }
  };

  let consumedUntil = 0;
  for (const match of content.matchAll(linkStart)) {
    if (match.index < consumedUntil) continue;
    if (match[0].startsWith("[")) {
      const start = match.index + match[0].length;
      const angled = content.charAt(start) === "<";
      const end = angled ? content.indexOf(">", start + 1) : findDestinationEnd(content, start, true);
      if (end < 0) continue;
      markdownEnd.lastIndex = end + Number(angled);
      if (markdownEnd.test(content)) {
        add(content.slice(start + Number(angled), end).replace(/\\([\\()])/g, "$1"));
        consumedUntil = markdownEnd.lastIndex;
      }
    } else {
      const end = findDestinationEnd(content, match.index, false);
      add(content.slice(match.index, end).replace(/[.,;:!?'"]+$/, ""));
      consumedUntil = end;
    }
  }

  return [...urls];
}

export function getTaskLinkTitle(url: string, index: number, count: number): string {
  if (count === 1) return "Open Link in Title";

  const { host, pathname, search, hash } = new URL(url);
  return `Open Link in Title (${index + 1}): ${host}${pathname}${search}${hash}`;
}
