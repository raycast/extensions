import { MAX_HISTORY_FIELD_BYTES } from "./outputHistory";
import { MAX_OUTPUT_CHARS } from "./params";
import { CommandDefinition } from "./types";

export const LARGE_OUTPUT_WARNING_BYTES = MAX_HISTORY_FIELD_BYTES;
export const MAX_ESTIMATE_SAMPLE_CHARS = 120;

export interface OutputSizeEstimate {
  bytes: number;
  lines: number;
  exact: boolean;
  sample: string;
  warning?: string;
}

const ID_LENGTHS: Record<string, number> = {
  uuidV4: 36,
  uuidV4NoDash: 32,
  uuidV7: 36,
  ulid: 26,
  cuid2: 24,
  nanoid: 21,
};

const ID_SAMPLES: Record<string, string> = {
  uuidV4: "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx",
  uuidV4NoDash: "xxxxxxxxxxxx4xxxyxxxxxxxxxxxxxxx",
  uuidV7: "xxxxxxxx-xxxx-7xxx-yxxx-xxxxxxxxxxxx",
  ulid: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
  cuid2: "tz4a98xxat96iws9zmbrgj3a",
  nanoid: "V1StGXR8_Z5jdHi6B-myT",
};

const FAKE_FIELD_AVG_BYTES: Record<string, number> = {
  color: 7,
  food: 16,
  animal: 8,
  word: 6,
  sentence: 45,
  paragraph: 280,
  loremSentence: 65,
  loremParagraph: 400,
};

const FAKE_FIELD_SAMPLES: Record<string, string> = {
  color: "indigo",
  food: "Margherita Pizza",
  animal: "fox",
  word: "sample",
  sentence: "Lorem ipsum dolor sit amet.",
  paragraph: "Lorem ipsum dolor sit amet, consectetur adipiscing elit...",
  loremSentence: "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
  loremParagraph: "Lorem ipsum dolor sit amet, consectetur adipiscing elit...",
};

function parseOptionalInt(raw: string | undefined, fallback: number): number | null {
  const trimmed = raw?.trim() ?? "";
  if (trimmed === "") return fallback;
  if (!/^-?\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) ? n : null;
}

function parseOptionalBigInt(raw: string | undefined, fallback: bigint, hex: boolean): bigint | null {
  const trimmed = raw?.trim() ?? "";
  if (trimmed === "") return fallback;
  if (hex) {
    const m = /^(-)?(?:0x)?([0-9a-f]+)$/i.exec(trimmed);
    if (!m) return null;
    const val = BigInt(`0x${m[2]}`);
    return m[1] ? -val : val;
  }
  if (!/^-?\d+$/.test(trimmed)) return null;
  return BigInt(trimmed);
}

function utf8Bytes(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

function countNewlines(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) count++;
  }
  return count;
}

function truncateSample(text: string, maxChars = MAX_ESTIMATE_SAMPLE_CHARS): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}…`;
}

function formatBytesShort(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function buildWarning(bytes: number): string | undefined {
  if (bytes > MAX_OUTPUT_CHARS) {
    return `Estimated output (~${formatBytesShort(bytes)}) exceeds the ${formatBytesShort(MAX_OUTPUT_CHARS)} output limit.`;
  }
  if (bytes > LARGE_OUTPUT_WARNING_BYTES) {
    return `Large estimated output (~${formatBytesShort(bytes)}, exceeds the 50 KiB output history cap).`;
  }
  return undefined;
}

function estimateRepeatText(input: string, params: Record<string, string>): OutputSizeEstimate | null {
  const count = parseOptionalInt(params.repeatCount, 2);
  if (count === null || count < 2) return null;
  const separator = params.separator ?? "";
  const sepBytes = utf8Bytes(separator);
  const sepNewlines = countNewlines(separator);
  const repeatEachLine = params.repeatEachLine === "yes";

  if (repeatEachLine) {
    const eol = input.includes("\r\n") ? "\r\n" : "\n";
    const normalized = input.replace(/\r\n/g, "\n");
    const hadTrailing = normalized.endsWith("\n");
    const body = hadTrailing ? normalized.slice(0, -1) : normalized;
    const rawLines = body.split("\n");
    const eolBytes = utf8Bytes(eol);
    let totalBytes = 0;
    let totalLines = 0;
    const sampleParts: string[] = [];
    let sampleLen = 0;

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      totalBytes += utf8Bytes(line) * count + sepBytes * (count - 1);
      if (i < rawLines.length - 1) totalBytes += eolBytes;
      totalLines += 1 + sepNewlines * (count - 1);
      if (sampleLen < MAX_ESTIMATE_SAMPLE_CHARS) {
        const previewCopies = Math.min(count, 3);
        const part = previewCopies > 1 ? `${line}${separator}`.repeat(previewCopies - 1) + line : line;
        sampleParts.push(part);
        sampleLen += part.length + eol.length;
      }
    }
    if (hadTrailing && totalBytes > 0) {
      totalBytes += eolBytes;
      totalLines += 1;
    }

    return {
      bytes: totalBytes,
      lines: totalLines,
      exact: true,
      sample: truncateSample(sampleParts.join(eol)),
      warning: buildWarning(totalBytes),
    };
  }

  const inputBytes = utf8Bytes(input);
  const totalBytes = inputBytes * count + sepBytes * (count - 1);
  const inputNewlines = countNewlines(input);
  const totalLines = inputNewlines * count + sepNewlines * (count - 1) + 1;

  let sample = "";
  for (let i = 0; i < count && sample.length < MAX_ESTIMATE_SAMPLE_CHARS; i++) {
    if (i > 0) sample += separator;
    sample += input;
  }

  return {
    bytes: totalBytes,
    lines: totalLines,
    exact: true,
    sample: truncateSample(sample),
    warning: buildWarning(totalBytes),
  };
}

function estimateGenerateRandomString(params: Record<string, string>): OutputSizeEstimate | null {
  const minLength = parseOptionalInt(params.minLength, 16);
  const rawMax = params.maxLength?.trim() ?? "";
  const maxLength = rawMax === "" ? minLength : parseOptionalInt(rawMax, minLength ?? 16);
  const count = parseOptionalInt(params.count, 5);
  if (minLength === null || maxLength === null || count === null) return null;
  if (minLength < 1 || maxLength < minLength || count < 1) return null;

  const customAlphabet = params.customAlphabet ?? "";
  let avgCharBytes = 1;
  let uniformWidth = true;
  if (customAlphabet.length > 0) {
    const chars = Array.from(new Set(Array.from(customAlphabet)));
    const byteLens = chars.map((ch) => utf8Bytes(ch));
    const totalCharBytes = byteLens.reduce((sum, b) => sum + b, 0);
    avgCharBytes = chars.length > 0 ? totalCharBytes / chars.length : 1;
    uniformWidth = byteLens.every((b) => b === byteLens[0]);
  }

  const avgLen = (minLength + maxLength) / 2;
  const bytes = Math.round(count * avgLen * avgCharBytes + Math.max(0, count - 1));
  const exact = minLength === maxLength && uniformWidth;
  const sampleWord = customAlphabet
    ? Array.from(customAlphabet).slice(0, Math.min(minLength, 24)).join("")
    : "a".repeat(Math.min(minLength, 24));
  const sample = count > 1 ? `${sampleWord}\n${sampleWord}${count > 2 ? "\n…" : ""}` : sampleWord;

  return {
    bytes,
    lines: count,
    exact,
    sample: truncateSample(sample),
    warning: buildWarning(bytes),
  };
}

function estimateGenerateRandomNumber(params: Record<string, string>): OutputSizeEstimate | null {
  const type = params.type || "int";
  const count = parseOptionalInt(params.count, 5);
  if (count === null || count < 1) return null;

  let avgItemBytes: number;
  let sampleItem: string;

  if (type === "hex") {
    const min = parseOptionalBigInt(params.min, 1n, true);
    const max = parseOptionalBigInt(params.max, 0xffn, true);
    if (min === null || max === null) return null;
    const minStr = min.toString(16);
    const maxStr = max.toString(16);
    avgItemBytes = (minStr.length + maxStr.length) / 2;
    sampleItem = `${minStr}..${maxStr}`;
  } else if (type === "float") {
    const minVal = params.min?.trim() ? Number(params.min.trim()) : 0;
    const maxVal = params.max?.trim() ? Number(params.max.trim()) : 1;
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return null;
    const decimals = params.decimals?.trim() ? parseOptionalInt(params.decimals, 0) : null;
    if (decimals !== null && (decimals < 0 || decimals > 20)) return null;
    const intWidth = Math.max(
      Math.trunc(Math.abs(minVal)).toString().length,
      Math.trunc(Math.abs(maxVal)).toString().length,
    );
    const fracWidth = decimals !== null ? (decimals > 0 ? decimals + 1 : 0) : 16;
    const signWidth = minVal < 0 || maxVal < 0 ? 0.5 : 0;
    avgItemBytes = intWidth + fracWidth + signWidth;
    sampleItem = decimals !== null ? minVal.toFixed(decimals) : String(minVal);
  } else {
    const min = parseOptionalBigInt(params.min, 1n, false);
    const max = parseOptionalBigInt(params.max, 100n, false);
    if (min === null || max === null) return null;
    const minStr = min.toString(10);
    const maxStr = max.toString(10);
    avgItemBytes = (minStr.length + maxStr.length) / 2;
    sampleItem = `${minStr}..${maxStr}`;
  }

  const bytes = Math.round(count * avgItemBytes + Math.max(0, count - 1));
  return {
    bytes,
    lines: count,
    exact: false,
    sample: truncateSample(count > 1 ? `${sampleItem}\n…` : sampleItem),
    warning: buildWarning(bytes),
  };
}

function estimateInsertNumberSequence(params: Record<string, string>): OutputSizeEstimate | null {
  const base = params.base || "decimal";
  const isHex = base === "hex";
  const start = parseOptionalBigInt(params.start, 1n, isHex);
  const step = parseOptionalBigInt(params.step, 1n, isHex);
  const padWidth = parseOptionalInt(params.padWidth, 0);
  if (start === null || step === null || step === 0n || padWidth === null || padWidth < 0) return null;

  const rawEnd = params.endValue?.trim() ?? "";
  let itemCount: number;
  if (rawEnd !== "") {
    const end = parseOptionalBigInt(rawEnd, start, isHex);
    if (end === null) return null;
    if ((step > 0n && end < start) || (step < 0n && end > start)) return null;
    const dist = step > 0n ? end - start : start - end;
    const mag = step > 0n ? step : -step;
    const itemsBig = dist / mag + 1n;
    if (itemsBig > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    itemCount = Number(itemsBig);
  } else {
    const count = parseOptionalInt(params.count, 10);
    if (count === null || count < 1) return null;
    itemCount = count;
  }

  const radix = isHex ? 16 : 10;
  let totalBytes = 0;
  const sampleItems: string[] = [];
  let exact = base !== "roman";

  if (base === "roman") {
    totalBytes = itemCount * 4 + Math.max(0, itemCount - 1);
    sampleItems.push("I", "II", "III");
  } else if (itemCount <= 2000) {
    let cur = start;
    for (let i = 0; i < itemCount; i++) {
      const neg = cur < 0n;
      const abs = (neg ? -cur : cur).toString(radix);
      const formatted = `${neg ? "-" : ""}${padWidth > 0 ? abs.padStart(padWidth, "0") : abs}`;
      totalBytes += formatted.length;
      if (i < itemCount - 1) totalBytes += 1;
      if (sampleItems.length < 3) sampleItems.push(formatted);
      cur += step;
    }
  } else {
    exact = false;
    const last = start + step * BigInt(itemCount - 1);
    const fmt = (v: bigint) => {
      const neg = v < 0n;
      const abs = (neg ? -v : v).toString(radix);
      return `${neg ? "-" : ""}${padWidth > 0 ? abs.padStart(padWidth, "0") : abs}`;
    };
    const firstStr = fmt(start);
    const lastStr = fmt(last);
    const avgLen = (firstStr.length + lastStr.length) / 2;
    totalBytes = Math.round(itemCount * avgLen + Math.max(0, itemCount - 1));
    sampleItems.push(firstStr, fmt(start + step), lastStr);
  }

  return {
    bytes: totalBytes,
    lines: itemCount,
    exact,
    sample: truncateSample(sampleItems.slice(0, itemCount).join("\n")),
    warning: buildWarning(totalBytes),
  };
}

function estimateFakeThingsText(params: Record<string, string>): OutputSizeEstimate | null {
  const field = params.field || "loremParagraph";
  const count = parseOptionalInt(params.count, 5);
  const maxChars = parseOptionalInt(params.maxChars, 0);
  const exactWordCount = parseOptionalInt(params.exactWordCount, 0);
  if (
    count === null ||
    count < 1 ||
    maxChars === null ||
    maxChars < 0 ||
    exactWordCount === null ||
    exactWordCount < 0
  ) {
    return null;
  }

  let bytes: number;
  let lines: number;
  const sampleBase = FAKE_FIELD_SAMPLES[field] ?? "Sample generated text";

  if (exactWordCount > 0) {
    bytes = Math.round(exactWordCount * 6.5);
    lines = 1;
  } else {
    const avgBytes = FAKE_FIELD_AVG_BYTES[field] ?? 32;
    const sepBytes = field === "paragraph" || field === "loremParagraph" ? 2 : 1;
    bytes = Math.round(count * avgBytes + Math.max(0, count - 1) * sepBytes);
    lines = field === "paragraph" || field === "loremParagraph" ? count * 2 - 1 : count;
  }

  if (maxChars > 0 && bytes > maxChars) {
    bytes = maxChars;
  }

  return {
    bytes,
    lines,
    exact: false,
    sample: truncateSample(maxChars > 0 ? sampleBase.slice(0, maxChars) : sampleBase),
    warning: buildWarning(bytes),
  };
}

function estimateGenerateIds(params: Record<string, string>): OutputSizeEstimate | null {
  const type = params.type || "uuidV4";
  const idLen = ID_LENGTHS[type] ?? 36;
  const count = parseOptionalInt(params.count, 1);
  if (count === null || count < 1) return null;

  const prefix = params.prefix ?? "";
  const separator = params.separator || "\n";
  const prefixBytes = utf8Bytes(prefix);
  const sepBytes = utf8Bytes(separator);
  const sepNewlines = countNewlines(separator);

  const bytes = count * (idLen + prefixBytes) + Math.max(0, count - 1) * sepBytes;
  const lines = Math.max(0, count - 1) * sepNewlines + 1;
  const sampleId = `${prefix}${ID_SAMPLES[type] ?? ID_SAMPLES.uuidV4}`;
  const sample = count > 1 ? `${sampleId}${separator}${sampleId}` : sampleId;

  return {
    bytes,
    lines,
    exact: true,
    sample: truncateSample(sample),
    warning: buildWarning(bytes),
  };
}

/**
 * Estimates output byte size, line count, exactness, and a short sample for Repeat
 * and high-volume generator commands without allocating large outputs.
 * Returns null for unsupported commands or invalid/incomplete parameter values.
 */
export function estimateCommandOutputSize(
  command: CommandDefinition,
  input: string,
  params: Record<string, string> = {},
): OutputSizeEstimate | null {
  switch (command.id) {
    case "textPowerTools.repeatText":
      return estimateRepeatText(input, params);
    case "textPowerTools.generateRandomString":
      return estimateGenerateRandomString(params);
    case "textPowerTools.generateRandomNumber":
      return estimateGenerateRandomNumber(params);
    case "textPowerTools.insertNumberSequence":
      return estimateInsertNumberSequence(params);
    case "textPowerTools.generateFakeThingsText":
      return estimateFakeThingsText(params);
    case "textPowerTools.generateIds":
      return estimateGenerateIds(params);
    default:
      return null;
  }
}
