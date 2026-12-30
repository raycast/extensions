export interface UnifiedDiffResult {
  diff: string;
  added: number;
  removed: number;
  changed: boolean;
  approximate: boolean;
}

type DiffOpKind = "equal" | "remove" | "add";

interface DiffOp {
  kind: DiffOpKind;
  line: string;
}

const MAX_LCS_CELLS = 2_000_000;

function splitDiffLines(text: string): string[] {
  return text.length === 0 ? [] : text.split("\n");
}

function groupHunkRanges(ops: DiffOp[], contextLines: number): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  for (let i = 0; i < ops.length; i++) {
    if (ops[i].kind === "equal") {
      continue;
    }
    const start = Math.max(0, i - contextLines);
    const end = Math.min(ops.length, i + 1 + contextLines);
    if (ranges.length > 0 && start <= ranges[ranges.length - 1][1]) {
      ranges[ranges.length - 1][1] = Math.max(ranges[ranges.length - 1][1], end);
    } else {
      ranges.push([start, end]);
    }
  }
  return ranges;
}

function normalizeChangeOrder(ops: DiffOp[]): DiffOp[] {
  const result: DiffOp[] = [];
  let i = 0;
  while (i < ops.length) {
    if (ops[i].kind === "equal") {
      result.push(ops[i]);
      i++;
      continue;
    }
    const removes: DiffOp[] = [];
    const adds: DiffOp[] = [];
    while (i < ops.length && ops[i].kind !== "equal") {
      if (ops[i].kind === "remove") {
        removes.push(ops[i]);
      } else {
        adds.push(ops[i]);
      }
      i++;
    }
    result.push(...removes, ...adds);
  }
  return result;
}

function buildUnifiedOutput(rawOps: DiffOp[], contextLines: number, approximate = false): UnifiedDiffResult {
  const ops = normalizeChangeOrder(rawOps);
  const ranges = groupHunkRanges(ops, contextLines);
  if (ranges.length === 0) {
    return { diff: "", added: 0, removed: 0, changed: false, approximate };
  }

  const oldPos: number[] = new Array(ops.length + 1);
  const newPos: number[] = new Array(ops.length + 1);
  oldPos[0] = 0;
  newPos[0] = 0;
  for (let i = 0; i < ops.length; i++) {
    oldPos[i + 1] = oldPos[i] + (ops[i].kind !== "add" ? 1 : 0);
    newPos[i + 1] = newPos[i] + (ops[i].kind !== "remove" ? 1 : 0);
  }

  let added = 0;
  let removed = 0;
  const outputLines: string[] = [];

  for (const [start, end] of ranges) {
    let oldCount = 0;
    let newCount = 0;
    const hunkLines: string[] = [];

    for (let i = start; i < end; i++) {
      const op = ops[i];
      if (op.kind === "equal") {
        oldCount++;
        newCount++;
        hunkLines.push(` ${op.line}`);
      } else if (op.kind === "remove") {
        oldCount++;
        removed++;
        hunkLines.push(`-${op.line}`);
      } else {
        newCount++;
        added++;
        hunkLines.push(`+${op.line}`);
      }
    }

    const oldStart = oldCount === 0 ? oldPos[start] : oldPos[start] + 1;
    const newStart = newCount === 0 ? newPos[start] : newPos[start] + 1;
    outputLines.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
    outputLines.push(...hunkLines);
  }

  return {
    diff: outputLines.join("\n"),
    added,
    removed,
    changed: added > 0 || removed > 0,
    approximate,
  };
}

export function formatUnifiedDiff(before: string, after: string, contextLines = 3): UnifiedDiffResult {
  if (before === after) {
    return { diff: "", added: 0, removed: 0, changed: false, approximate: false };
  }

  const ctx = Math.max(0, Math.floor(contextLines));
  const linesA = splitDiffLines(before);
  const linesB = splitDiffLines(after);

  let prefix = 0;
  const minLen = Math.min(linesA.length, linesB.length);
  while (prefix < minLen && linesA[prefix] === linesB[prefix]) {
    prefix++;
  }

  let suffix = 0;
  const maxSuffix = minLen - prefix;
  while (suffix < maxSuffix && linesA[linesA.length - 1 - suffix] === linesB[linesB.length - 1 - suffix]) {
    suffix++;
  }

  const ops: DiffOp[] = [];
  for (let i = 0; i < prefix; i++) {
    ops.push({ kind: "equal", line: linesA[i] });
  }

  const midA = linesA.slice(prefix, linesA.length - suffix);
  const midB = linesB.slice(prefix, linesB.length - suffix);

  let approximate = false;
  if (midA.length === 0) {
    for (const line of midB) {
      ops.push({ kind: "add", line });
    }
  } else if (midB.length === 0) {
    for (const line of midA) {
      ops.push({ kind: "remove", line });
    }
  } else if (midA.length * midB.length > MAX_LCS_CELLS) {
    approximate = true;
    for (const line of midA) {
      ops.push({ kind: "remove", line });
    }
    for (const line of midB) {
      ops.push({ kind: "add", line });
    }
  } else {
    const m = midA.length;
    const n = midB.length;
    const width = n + 1;
    const dp = new Uint32Array((m + 1) * width);

    for (let i = m - 1; i >= 0; i--) {
      const rowOffset = i * width;
      const nextRowOffset = (i + 1) * width;
      const lineA = midA[i];
      for (let j = n - 1; j >= 0; j--) {
        if (lineA === midB[j]) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
        } else {
          const down = dp[nextRowOffset + j];
          const right = dp[rowOffset + j + 1];
          dp[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        ops.push({ kind: "equal", line: midA[i] });
        i++;
        j++;
      } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
        ops.push({ kind: "remove", line: midA[i] });
        i++;
      } else {
        ops.push({ kind: "add", line: midB[j] });
        j++;
      }
    }
    while (i < m) {
      ops.push({ kind: "remove", line: midA[i] });
      i++;
    }
    while (j < n) {
      ops.push({ kind: "add", line: midB[j] });
      j++;
    }
  }

  for (let i = linesA.length - suffix; i < linesA.length; i++) {
    ops.push({ kind: "equal", line: linesA[i] });
  }

  return buildUnifiedOutput(ops, ctx, approximate);
}

export interface InlineChangeHighlight {
  before: string;
  after: string;
  changed: boolean;
  summary: string;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * Produces a concise inline diff highlight for short strings using `[-removed-]`
 * and `[+added+]` markers without splitting UTF-16 surrogate pairs or injecting
 * any BiDi control characters.
 */
export function formatInlineChangeHighlight(before: string, after: string, maxChars = 240): InlineChangeHighlight {
  if (before === after) {
    return { before, after, changed: false, summary: before };
  }

  const minLen = Math.min(before.length, after.length);
  let prefixLen = 0;
  while (prefixLen < minLen && before.charCodeAt(prefixLen) === after.charCodeAt(prefixLen)) {
    prefixLen += 1;
  }
  if (
    prefixLen > 0 &&
    isHighSurrogate(before.charCodeAt(prefixLen - 1)) &&
    ((prefixLen < before.length && isLowSurrogate(before.charCodeAt(prefixLen))) ||
      (prefixLen < after.length && isLowSurrogate(after.charCodeAt(prefixLen))))
  ) {
    prefixLen -= 1;
  }

  const maxSuffix = minLen - prefixLen;
  let suffixLen = 0;
  while (
    suffixLen < maxSuffix &&
    before.charCodeAt(before.length - 1 - suffixLen) === after.charCodeAt(after.length - 1 - suffixLen)
  ) {
    suffixLen += 1;
  }
  if (
    suffixLen > 0 &&
    isLowSurrogate(before.charCodeAt(before.length - suffixLen)) &&
    ((before.length - suffixLen > 0 && isHighSurrogate(before.charCodeAt(before.length - suffixLen - 1))) ||
      (after.length - suffixLen > 0 && isHighSurrogate(after.charCodeAt(after.length - suffixLen - 1))))
  ) {
    suffixLen -= 1;
  }

  const prefix = before.slice(0, prefixLen);
  const midBefore = before.slice(prefixLen, before.length - suffixLen);
  const midAfter = after.slice(prefixLen, after.length - suffixLen);
  const suffix = before.slice(before.length - suffixLen);

  const clipSide = (text: string, limit: number, fromEnd: boolean): string => {
    if (text.length <= limit) return text;
    if (fromEnd) {
      let start = text.length - limit;
      if (start > 0 && isLowSurrogate(text.charCodeAt(start)) && isHighSurrogate(text.charCodeAt(start - 1))) {
        start += 1;
      }
      return `…${text.slice(start)}`;
    }
    let end = limit;
    if (end > 0 && end < text.length && isHighSurrogate(text.charCodeAt(end - 1))) {
      end -= 1;
    }
    return `${text.slice(0, end)}…`;
  };

  const ctxLimit = Math.max(12, Math.floor(maxChars / 4));
  const midLimit = Math.max(24, Math.floor(maxChars / 2));
  const displayPrefix = clipSide(prefix, ctxLimit, true);
  const displaySuffix = clipSide(suffix, ctxLimit, false);
  const displayBefore = clipSide(midBefore, midLimit, false);
  const displayAfter = clipSide(midAfter, midLimit, false);

  const parts = [displayPrefix];
  if (displayBefore.length > 0) {
    parts.push(`[-${displayBefore}-]`);
  }
  if (displayAfter.length > 0) {
    parts.push(`[+${displayAfter}+]`);
  }
  parts.push(displaySuffix);

  return {
    before: midBefore,
    after: midAfter,
    changed: true,
    summary: parts.join(""),
  };
}
