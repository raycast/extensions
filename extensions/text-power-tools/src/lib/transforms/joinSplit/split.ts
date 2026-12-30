import { parseIntParam } from "../../params";
import { countGraphemes, segmentGraphemes } from "../../text";
import { ExecutionResult, joinLines, splitLinesPreserveEmpty } from "../../types";

export type SplitLinesMode =
  "bySeparator" | "everyNthLine" | "atMaxLengthWord" | "atMaxLengthHard" | "byRegex" | "boundedChunks";

export type ChunkUnit = "chars" | "bytes";

export interface SplitLinesOptions {
  respectQuotes?: boolean;
  keepDelimiter?: boolean;
  chunkUnit?: ChunkUnit;
}

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})/;

function measureLength(text: string, unit: ChunkUnit): number {
  return unit === "bytes" ? Buffer.byteLength(text, "utf8") : countGraphemes(text);
}

function advanceZeroLengthIndex(regex: RegExp, input: string): boolean {
  if (regex.lastIndex >= input.length) {
    return false;
  }
  if (regex.unicode || regex.flags.includes("v")) {
    const cp = input.codePointAt(regex.lastIndex);
    regex.lastIndex += cp !== undefined && cp > 0xffff ? 2 : 1;
  } else {
    regex.lastIndex += 1;
  }
  return true;
}

function compileSplitRegex(rawPattern: string): RegExp {
  if (!rawPattern) {
    throw new Error("Regex pattern cannot be empty.");
  }
  let source = rawPattern;
  let flags = "gu";
  const literalMatch = /^\/(.+)\/([dgimsuvy]*)$/.exec(rawPattern);
  if (literalMatch) {
    source = literalMatch[1];
    flags = literalMatch[2];
    if (!flags.includes("g")) {
      flags += "g";
    }
  }
  try {
    return new RegExp(source, flags);
  } catch (err) {
    throw new Error(`Invalid regex pattern: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function splitLineByRegex(line: string, pattern: string, keepDelimiter: boolean): string[] {
  const regex = compileSplitRegex(pattern);
  const parts: string[] = [];
  let lastEnd = 0;

  while (true) {
    const match = regex.exec(line);
    if (!match) {
      break;
    }
    const matched = match[0];
    if (matched.length === 0) {
      if (!(match.index === 0 && lastEnd === 0)) {
        parts.push(line.slice(lastEnd, match.index));
        lastEnd = match.index;
      }
      if (!advanceZeroLengthIndex(regex, line)) {
        break;
      }
      continue;
    }
    parts.push(line.slice(lastEnd, match.index));
    if (keepDelimiter) {
      parts.push(matched);
    }
    lastEnd = match.index + matched.length;
  }
  parts.push(line.slice(lastEnd));
  return parts;
}

interface AtomicBlock {
  text: string;
  isCodeFence: boolean;
}

function parseAtomicBlocks(input: string): AtomicBlock[] {
  const lines = input.replace(/\r\n?/g, "\n").split("\n");
  const blocks: AtomicBlock[] = [];
  let current: string[] = [];
  let fenceChar: string | null = null;
  let fenceLen = 0;

  const flushText = () => {
    if (current.length > 0) {
      const joined = current.join("\n").trim();
      if (joined !== "") {
        blocks.push({ text: joined, isCodeFence: false });
      }
      current = [];
    }
  };

  for (const line of lines) {
    if (fenceChar !== null) {
      current.push(line);
      const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
      if (closeRe.test(line)) {
        blocks.push({ text: current.join("\n"), isCodeFence: true });
        current = [];
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }

    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      flushText();
      fenceChar = fenceMatch[1][0];
      fenceLen = fenceMatch[1].length;
      current.push(line);
      continue;
    }

    if (line.trim() === "") {
      flushText();
      continue;
    }
    current.push(line);
  }

  if (fenceChar !== null && current.length > 0) {
    blocks.push({ text: current.join("\n"), isCodeFence: true });
  } else {
    flushText();
  }

  return blocks;
}

function splitTextHardByUnit(text: string, maxLen: number, unit: ChunkUnit): string[] {
  const graphemes = segmentGraphemes(text);
  const chunks: string[] = [];
  let current = "";
  let currentLen = 0;
  for (const g of graphemes) {
    const gLen = measureLength(g, unit);
    if (current !== "" && currentLen + gLen > maxLen) {
      chunks.push(current);
      current = g;
      currentLen = gLen;
    } else {
      current += g;
      currentLen += gLen;
    }
  }
  if (current !== "") {
    chunks.push(current);
  }
  return chunks;
}

function splitOversizedParagraph(text: string, maxBodyLen: number, unit: ChunkUnit): string[] {
  if (measureLength(text, unit) <= maxBodyLen) {
    return [text];
  }
  const words = text.split(/(\s+)/);
  const parts: string[] = [];
  let current = "";
  let currentLen = 0;

  for (const token of words) {
    if (token === "") continue;
    const tokenLen = measureLength(token, unit);
    if (current === "" && /^\s+$/.test(token)) {
      continue;
    }
    if (current !== "" && currentLen + tokenLen > maxBodyLen) {
      parts.push(current.trimEnd());
      if (/^\s+$/.test(token)) {
        current = "";
        currentLen = 0;
        continue;
      }
      if (tokenLen > maxBodyLen) {
        const sliced = splitTextHardByUnit(token, maxBodyLen, unit);
        parts.push(...sliced.slice(0, -1));
        current = sliced[sliced.length - 1] ?? "";
        currentLen = measureLength(current, unit);
      } else {
        current = token;
        currentLen = tokenLen;
      }
    } else if (current === "" && tokenLen > maxBodyLen) {
      const sliced = splitTextHardByUnit(token, maxBodyLen, unit);
      parts.push(...sliced.slice(0, -1));
      current = sliced[sliced.length - 1] ?? "";
      currentLen = measureLength(current, unit);
    } else {
      current += token;
      currentLen += tokenLen;
    }
  }
  if (current.trim() !== "") {
    parts.push(current.trimEnd());
  }
  return parts;
}

function packBoundedChunks(input: string, maxSize: number, unit: ChunkUnit): ExecutionResult {
  if (input.trim() === "") {
    return { output: "" };
  }
  const blocks = parseAtomicBlocks(input);
  if (blocks.length === 0) {
    return { output: "" };
  }

  let estimatedTotal = Math.max(1, blocks.length);
  let rawChunks: string[] = [];
  let oversizedCodeFence = false;

  for (let pass = 0; pass < 4; pass++) {
    const worstPrefix = `[${estimatedTotal}/${estimatedTotal}] `;
    const prefixLen = measureLength(worstPrefix, unit);
    const bodyBudget = maxSize - prefixLen;
    if (bodyBudget < 1) {
      throw new Error(
        `Max chunk size (${maxSize} ${unit}) is too small to fit chunk numbering "${worstPrefix.trim()}".`,
      );
    }

    rawChunks = [];
    oversizedCodeFence = false;
    let current = "";
    let currentLen = 0;

    for (const block of blocks) {
      const blockLen = measureLength(block.text, unit);
      if (block.isCodeFence && blockLen > bodyBudget) {
        if (current !== "") {
          rawChunks.push(current);
          current = "";
          currentLen = 0;
        }
        rawChunks.push(block.text);
        oversizedCodeFence = true;
        continue;
      }

      if (current === "" && blockLen <= bodyBudget) {
        current = block.text;
        currentLen = blockLen;
        continue;
      }

      const sep = "\n\n";
      const sepLen = measureLength(sep, unit);
      if (current !== "" && currentLen + sepLen + blockLen <= bodyBudget) {
        current += sep + block.text;
        currentLen += sepLen + blockLen;
        continue;
      }

      if (current !== "") {
        rawChunks.push(current);
        current = "";
        currentLen = 0;
      }

      if (blockLen <= bodyBudget) {
        current = block.text;
        currentLen = blockLen;
      } else {
        const splitParts = splitOversizedParagraph(block.text, bodyBudget, unit);
        rawChunks.push(...splitParts.slice(0, -1));
        current = splitParts[splitParts.length - 1] ?? "";
        currentLen = measureLength(current, unit);
      }
    }
    if (current !== "") {
      rawChunks.push(current);
    }

    const nextDigits = String(rawChunks.length).length;
    const estDigits = String(estimatedTotal).length;
    if (nextDigits === estDigits && rawChunks.length <= estimatedTotal) {
      break;
    }
    estimatedTotal = rawChunks.length;
  }

  const total = rawChunks.length;
  const numbered = rawChunks.map((body, idx) => `[${idx + 1}/${total}] ${body}`);
  return {
    output: numbered.join("\n\n"),
    message: `Split into ${total} chunk${total === 1 ? "" : "s"}`,
    warning: oversizedCodeFence
      ? "One or more fenced code blocks exceeded the chunk budget and were kept intact."
      : undefined,
  };
}

function parsePositiveIntValue(raw: string | undefined, label: string): number {
  const trimmed = raw?.trim() ?? "";
  if (trimmed === "") {
    throw new Error(`${label} must be a positive integer.`);
  }
  const value = parseIntParam(trimmed, 0, label);
  if (value < 1) {
    throw new Error(`${label} must be a positive integer.`);
  }
  return value;
}

function wrapLineAtWordBoundary(line: string, maxLength: number): string[] {
  if (line === "" || countGraphemes(line) <= maxLength) {
    return [line];
  }
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [""];
  }
  const wrapped: string[] = [];
  let current = words[0];
  let currentLen = countGraphemes(current);

  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    const wordLen = countGraphemes(word);
    if (currentLen + 1 + wordLen <= maxLength) {
      current += ` ${word}`;
      currentLen += 1 + wordLen;
    } else {
      wrapped.push(current);
      current = word;
      currentLen = wordLen;
    }
  }
  wrapped.push(current);
  return wrapped;
}

function wrapLineHard(line: string, maxLength: number): string[] {
  if (line === "") {
    return [""];
  }
  const graphemes = segmentGraphemes(line);
  if (graphemes.length <= maxLength) {
    return [line];
  }
  const chunks: string[] = [];
  for (let i = 0; i < graphemes.length; i += maxLength) {
    chunks.push(graphemes.slice(i, i + maxLength).join(""));
  }
  return chunks;
}

function splitLineRespectingQuotes(line: string, separator: string): string[] {
  const parts: string[] = [];
  let current = "";
  let inQuote: '"' | "'" | null = null;
  let i = 0;

  while (i < line.length) {
    const ch = line[i];

    if (inQuote !== null) {
      if (ch === inQuote) {
        if (i + 1 < line.length && line[i + 1] === inQuote) {
          current += inQuote;
          i += 2;
          continue;
        }
        inQuote = null;
        i += 1;
        continue;
      }
      current += ch;
      i += 1;
      continue;
    }

    if ((ch === '"' || ch === "'") && current === "") {
      inQuote = ch;
      i += 1;
      continue;
    }

    if (line.startsWith(separator, i)) {
      parts.push(current);
      current = "";
      i += separator.length;
      continue;
    }

    current += ch;
    i += 1;
  }

  if (inQuote !== null) {
    throw new Error("Unclosed quoted field.");
  }

  parts.push(current);
  return parts;
}

export function splitLinesResult(
  input: string,
  mode: SplitLinesMode,
  value: string,
  respectQuotesOrOptions: boolean | SplitLinesOptions = false,
): ExecutionResult {
  const options: SplitLinesOptions =
    typeof respectQuotesOrOptions === "boolean" ? { respectQuotes: respectQuotesOrOptions } : respectQuotesOrOptions;
  const respectQuotes = Boolean(options.respectQuotes);
  const keepDelimiter = Boolean(options.keepDelimiter);
  const chunkUnit: ChunkUnit = options.chunkUnit === "bytes" ? "bytes" : "chars";

  switch (mode) {
    case "bySeparator": {
      if (!value) {
        throw new Error("Split separator cannot be empty.");
      }
      const result: string[] = [];
      for (const line of splitLinesPreserveEmpty(input)) {
        result.push(...(respectQuotes ? splitLineRespectingQuotes(line, value) : line.split(value)));
      }
      return { output: joinLines(result) };
    }
    case "byRegex": {
      if (!value) {
        throw new Error("Regex pattern cannot be empty.");
      }
      const result: string[] = [];
      for (const line of splitLinesPreserveEmpty(input)) {
        result.push(...splitLineByRegex(line, value, keepDelimiter));
      }
      return { output: joinLines(result) };
    }
    case "boundedChunks": {
      const maxSize = parsePositiveIntValue(value, "Max chunk size");
      return packBoundedChunks(input, maxSize, chunkUnit);
    }
    case "everyNthLine": {
      const n = parsePositiveIntValue(value, "Lines per group");
      if (input === "") {
        return { output: "" };
      }
      const lines = splitLinesPreserveEmpty(input);
      const result: string[] = [];
      for (let i = 0; i < lines.length; i++) {
        if (i > 0 && i % n === 0) {
          result.push("");
        }
        result.push(lines[i]);
      }
      return { output: joinLines(result) };
    }
    case "atMaxLengthWord": {
      const maxLength = parsePositiveIntValue(value, "Max length");
      const result: string[] = [];
      for (const line of splitLinesPreserveEmpty(input)) {
        result.push(...wrapLineAtWordBoundary(line, maxLength));
      }
      return { output: joinLines(result) };
    }
    case "atMaxLengthHard": {
      const maxLength = parsePositiveIntValue(value, "Max length");
      const result: string[] = [];
      for (const line of splitLinesPreserveEmpty(input)) {
        result.push(...wrapLineHard(line, maxLength));
      }
      return { output: joinLines(result) };
    }
  }
}

export function splitLines(
  input: string,
  mode: SplitLinesMode,
  value: string,
  respectQuotesOrOptions: boolean | SplitLinesOptions = false,
): string {
  return splitLinesResult(input, mode, value, respectQuotesOrOptions).output;
}
