import type { Cheatsheet } from "./types";

export const PREVIEW_MAX_CHARACTERS = 100_000;
export const PREVIEW_MAX_LINES = 2_000;

export interface MarkdownPreview {
  markdown: string;
  truncated: boolean;
}

export function createMarkdownPreview(source: string): MarkdownPreview {
  const { prefix, truncated } = truncateForPreview(source);
  const protectedMarkdown = protectMarkdown(prefix);
  if (!truncated) {
    return { markdown: protectedMarkdown, truncated: false };
  }

  const notice = [
    "> **Preview truncated.** The full cheatsheet is still saved.",
    "> Search, copy, export and edit all use the complete Markdown.",
    "",
    "",
  ].join("\n");

  return { markdown: `${notice}${protectedMarkdown}`, truncated: true };
}

export function previewMarkdownForRecord(record: Pick<Cheatsheet, "markdown">): string {
  return createMarkdownPreview(record.markdown).markdown;
}

function truncateForPreview(source: string): { prefix: string; truncated: boolean } {
  const characterLimit = takeCharacters(source, PREVIEW_MAX_CHARACTERS);
  if (characterLimit.characterLength === source.length) {
    const lineLimit = takeLines(source, PREVIEW_MAX_LINES);
    if (lineLimit.end === source.length) {
      return { prefix: source, truncated: false };
    }
    return { prefix: source.slice(0, lineLimit.end), truncated: true };
  }

  const characterCut = preferLineBoundary(source, characterLimit.characterLength);
  const lineLimit = takeLines(source.slice(0, characterCut), PREVIEW_MAX_LINES);
  if (lineLimit.end < characterCut) {
    return { prefix: source.slice(0, lineLimit.end), truncated: true };
  }

  return { prefix: source.slice(0, characterCut), truncated: true };
}

function takeCharacters(source: string, limit: number): { characterLength: number } {
  let count = 0;
  let index = 0;
  for (const character of source) {
    if (count >= limit) {
      break;
    }
    index += character.length;
    count += 1;
  }
  return { characterLength: index };
}

function takeLines(source: string, limit: number): { end: number } {
  let lineCount = 0;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character !== "\n" && character !== "\r") {
      continue;
    }
    lineCount += 1;
    if (character === "\r" && source[index + 1] === "\n") {
      index += 1;
    }
    if (lineCount >= limit) {
      return { end: index + 1 };
    }
  }
  return { end: source.length };
}

function preferLineBoundary(source: string, cutoff: number): number {
  if (cutoff >= source.length || source[cutoff] === "\n" || source[cutoff] === "\r") {
    return cutoff;
  }
  const lastLineBreak = Math.max(source.lastIndexOf("\n", cutoff - 1), source.lastIndexOf("\r", cutoff - 1));
  return lastLineBreak >= 0 ? lastLineBreak + 1 : cutoff;
}

function protectMarkdown(markdown: string): string {
  const parts = markdown.split(/(\r\n|\n|\r)/);
  let fence: { marker: "`" | "~"; length: number } | null = null;
  const output: string[] = [];

  for (let index = 0; index < parts.length; index += 2) {
    const line = parts[index];
    const ending = parts[index + 1] ?? "";
    const closingFence = fence ? matchClosingFence(line, fence) : false;

    if (closingFence && fence) {
      fence = null;
      output.push(line, ending);
      continue;
    }

    if (!fence) {
      const opening = matchOpeningFence(line);
      if (opening) {
        fence = opening;
        output.push(line, ending);
        continue;
      }
    }

    if (fence) {
      output.push(line, ending);
      continue;
    }

    const protectedLine = protectInlineLine(line);
    output.push(protectReferenceDefinition(protectedLine), ending);
  }

  return output.join("");
}

function matchOpeningFence(line: string): { marker: "`" | "~"; length: number } | null {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
  if (!match) {
    return null;
  }
  const markerText = match[1];
  // CommonMark forbids backticks in the info string of a backtick fence,
  // while tilde fences may contain them.
  if (markerText[0] === "`" && match[2].includes("`")) {
    return null;
  }
  return { marker: markerText[0] as "`" | "~", length: markerText.length };
}

function matchClosingFence(line: string, fence: { marker: "`" | "~"; length: number }): boolean {
  const match = /^ {0,3}(`{3,}|~{3,})[ \t]*$/u.exec(line);
  return Boolean(match && match[1][0] === fence.marker && match[1].length >= fence.length);
}

function protectInlineLine(line: string): string {
  const segments: string[] = [];
  let segmentStart = 0;
  let index = 0;

  while (index < line.length) {
    if (line[index] !== "`") {
      index += 1;
      continue;
    }

    const runLength = countBackticks(line, index);
    const closingIndex = findClosingBacktickRun(line, index + runLength, runLength);
    if (closingIndex === -1) {
      index += runLength;
      continue;
    }

    segments.push(protectTextSegment(line.slice(segmentStart, index)));
    segments.push(line.slice(index, closingIndex + runLength));
    index = closingIndex + runLength;
    segmentStart = index;
  }

  segments.push(protectTextSegment(line.slice(segmentStart)));
  return segments.join("");
}

function countBackticks(value: string, start: number): number {
  let end = start;
  while (value[end] === "`") {
    end += 1;
  }
  return end - start;
}

function findClosingBacktickRun(value: string, start: number, runLength: number): number {
  let index = start;
  while (index < value.length) {
    if (value[index] !== "`") {
      index += 1;
      continue;
    }
    const currentRun = countBackticks(value, index);
    if (currentRun === runLength) {
      return index;
    }
    index += currentRun;
  }
  return -1;
}

function protectTextSegment(segment: string): string {
  const withoutInlineImages = replaceInlineImages(segment);
  const withoutLinks = sanitizeInlineLinks(withoutInlineImages);
  const withoutReferenceImages = replaceReferenceImages(withoutLinks);
  return escapeHtml(withoutReferenceImages);
}

function replaceInlineImages(segment: string): string {
  let output = "";
  let index = 0;

  while (index < segment.length) {
    if (segment[index] !== "!" || segment[index + 1] !== "[") {
      output += segment[index];
      index += 1;
      continue;
    }

    const altEnd = findUnescaped(segment, "]", index + 2);
    if (altEnd === -1) {
      output += segment[index];
      index += 1;
      continue;
    }

    const alt = segment.slice(index + 2, altEnd);
    if (segment[altEnd + 1] === "(") {
      const destinationEnd = findClosingParen(segment, altEnd + 2);
      if (destinationEnd !== -1) {
        output += imagePlaceholder(alt);
        index = destinationEnd + 1;
        continue;
      }
    }

    output += segment[index];
    index += 1;
  }

  return output;
}

function replaceReferenceImages(segment: string): string {
  return segment.replace(
    /!\[([^\]\n]*)\]\[[^\]\n]*\]|!\[([^\]\n]*)\](?!\()/gu,
    (_match, fullAlt: string, shortAlt: string) => {
      return imagePlaceholder(fullAlt ?? shortAlt ?? "");
    },
  );
}

function imagePlaceholder(alt: string): string {
  const cleanAlt = alt.replace(/[\r\n]+/gu, " ").trim();
  return cleanAlt ? `Image omitted: ${cleanAlt}` : "Image omitted";
}

function findUnescaped(value: string, target: string, start: number): number {
  for (let index = start; index < value.length; index += 1) {
    if (value[index] === "\\" && value[index + 1] === target) {
      index += 1;
      continue;
    }
    if (value[index] === target) {
      return index;
    }
  }
  return -1;
}

function findClosingParen(value: string, start: number): number {
  let depth = 1;
  let index = start;

  while (index < value.length) {
    const character = value[index];
    if (character === "\\") {
      index += 2;
      continue;
    }
    if (character === "(") {
      depth += 1;
    } else if (character === ")") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
    index += 1;
  }

  return -1;
}

function sanitizeInlineLinks(segment: string): string {
  return segment.replace(/\[([^\]\n]*)\]\(([^)\n]*)\)/gu, (match, label: string, destination: string) => {
    const trimmed = destination.trim();
    const url = trimmed.startsWith("<")
      ? trimmed.slice(1, trimmed.indexOf(">") === -1 ? undefined : trimmed.indexOf(">"))
      : trimmed.split(/\s+/u)[0];
    return isAllowedLinkDestination(url) ? match : `${label} (link omitted)`;
  });
}

function isAllowedLinkDestination(destination: string): boolean {
  const normalized = destination.trim().toLowerCase();
  return (
    normalized.startsWith("http://") ||
    normalized.startsWith("https://") ||
    normalized.startsWith("mailto:") ||
    normalized.startsWith("#")
  );
}

function protectReferenceDefinition(line: string): string {
  const match = /^(\s{0,3}\[[^\]\n]+\]:\s*)(<?)([^\s>]+)(>?.*)$/u.exec(line);
  if (!match || isAllowedLinkDestination(match[3])) {
    return line;
  }
  return "> Link omitted";
}

function escapeHtml(segment: string): string {
  const placeholderPrefix = choosePlaceholderPrefix(segment);
  const safeAutolinks: Array<{ token: string; value: string }> = [];
  let output = segment.replace(
    /<(?:https?:\/\/|mailto:)[^<>\s]+>|[\w.!#$%&'*+/=?^`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gu,
    (match) => {
      const token = `${placeholderPrefix}${safeAutolinks.length}__`;
      safeAutolinks.push({ token, value: match });
      return token;
    },
  );

  output = output.replace(/<\/?[A-Za-z][^<>]*>/gu, (tag) => {
    if (/^<img\b/iu.test(tag)) {
      const alt = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu.exec(tag);
      return imagePlaceholder(alt?.[1] ?? alt?.[2] ?? alt?.[3] ?? "");
    }
    return escapeTag(tag);
  });
  output = output.replace(/<!--[\s\S]*?-->/gu, (comment) => escapeTag(comment));
  output = output.replace(/<[^<>]+>/gu, (tag) => escapeTag(tag));
  output = output.replace(/</gu, "&lt;");

  for (const { token, value } of safeAutolinks) {
    output = output.split(token).join(value);
  }
  return output;
}

function escapeTag(tag: string): string {
  return tag.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
}

function choosePlaceholderPrefix(segment: string): string {
  let prefix = "RAYCAST_AUTOLINK_";
  while (segment.includes(prefix)) {
    prefix += "_";
  }
  return prefix;
}
