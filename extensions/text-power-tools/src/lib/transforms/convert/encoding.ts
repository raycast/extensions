import { ExecutionResult, TransformSettings } from "../../types";

export type EncodingMode =
  | "toUtf8Hex"
  | "fromUtf8Hex"
  | "toUtf16LeHex"
  | "fromUtf16LeHex"
  | "toUtf16BeHex"
  | "fromUtf16BeHex"
  | "toBinaryBytes"
  | "fromBinaryBytes"
  | "toDecimalBytes"
  | "fromDecimalBytes"
  | "toLatin1Hex"
  | "fromLatin1Hex"
  | "fixMojibakeLatin1ToUtf8"
  | "fixMojibakeUtf8ToLatin1";

function parseHexBytes(input: string, requireEvenBytes = false): Buffer {
  const stripped = input.replace(/0x/gi, "").replace(/[\s,:;-]+/g, "");
  if (stripped.length === 0) {
    return Buffer.alloc(0);
  }
  if (!/^[0-9a-f]+$/i.test(stripped)) {
    throw new Error("Input contains invalid hexadecimal characters.");
  }
  if (stripped.length % 2 !== 0) {
    throw new Error("Hex byte input must contain an even number of hex digits.");
  }
  const buffer = Buffer.from(stripped, "hex");
  if (requireEvenBytes && buffer.length % 2 !== 0) {
    throw new Error("UTF-16 hex input must contain an even number of bytes.");
  }
  return buffer;
}

function formatHexBytes(buffer: Buffer, uppercase: boolean): string {
  if (buffer.length === 0) {
    return "";
  }
  const parts: string[] = [];
  for (const byte of buffer) {
    const hex = byte.toString(16).padStart(2, "0");
    parts.push(uppercase ? hex.toUpperCase() : hex);
  }
  return parts.join(" ");
}

export type BomMode = "keep" | "add" | "strip";

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const UTF16LE_BOM = Buffer.from([0xff, 0xfe]);
const UTF16BE_BOM = Buffer.from([0xfe, 0xff]);

function hasPrefixBytes(buf: Buffer, prefix: Buffer): boolean {
  return buf.length >= prefix.length && buf.subarray(0, prefix.length).equals(prefix);
}

function getBomForEncoding(encoding: "utf-8" | "utf-16le" | "utf-16be"): Buffer {
  if (encoding === "utf-16le") return UTF16LE_BOM;
  if (encoding === "utf-16be") return UTF16BE_BOM;
  return UTF8_BOM;
}

function applyTextBom(input: string, bomMode: BomMode): { text: string; report: string } {
  const hasBom = input.startsWith("\uFEFF");
  const report = hasBom ? "Input BOM: present (U+FEFF)" : "Input BOM: none";
  if (bomMode === "strip" && hasBom) {
    return { text: input.slice(1), report };
  }
  if (bomMode === "add" && !hasBom) {
    return { text: `\uFEFF${input}`, report };
  }
  return { text: input, report };
}

function detectBufferBomLabel(buffer: Buffer): string | null {
  if (hasPrefixBytes(buffer, UTF8_BOM)) return "UTF-8 (EF BB BF)";
  if (hasPrefixBytes(buffer, UTF16LE_BOM)) return "UTF-16LE (FF FE)";
  if (hasPrefixBytes(buffer, UTF16BE_BOM)) return "UTF-16BE (FE FF)";
  return null;
}

function decodeTextStrict(buffer: Buffer, encoding: "utf-8" | "utf-16le" | "utf-16be"): string {
  try {
    return new TextDecoder(encoding, { fatal: true, ignoreBOM: true }).decode(buffer);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid ${encoding.toUpperCase()} byte sequence: ${reason}`);
  }
}

function decodeWithBomMode(
  buffer: Buffer,
  encoding: "utf-8" | "utf-16le" | "utf-16be",
  bomMode: BomMode,
): ExecutionResult {
  const detectedLabel = detectBufferBomLabel(buffer);
  const expectedBom = getBomForEncoding(encoding);
  const hasExpectedBom = hasPrefixBytes(buffer, expectedBom);
  const report = detectedLabel ? `Input BOM: present (${detectedLabel})` : "Input BOM: none";

  let working = buffer;
  if (bomMode === "strip" && hasExpectedBom) {
    working = buffer.subarray(expectedBom.length);
  }

  let output = decodeTextStrict(working, encoding);
  if (bomMode === "add" && !output.startsWith("\uFEFF")) {
    output = `\uFEFF${output}`;
  }
  return { output, report };
}

function ensureLatin1String(input: string): void {
  let position = 1;
  for (let i = 0; i < input.length;) {
    const codePoint = input.codePointAt(i)!;
    const ch = String.fromCodePoint(codePoint);
    if (codePoint > 0xff) {
      throw new Error(
        `Character "${ch}" (U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}) at position ${position} is outside Latin-1 range (0x00–0xFF).`,
      );
    }
    i += codePoint > 0xffff ? 2 : 1;
    position += 1;
  }
}

export function convertEncoding(
  input: string,
  mode: EncodingMode,
  settings: TransformSettings,
  bomMode: BomMode = "keep",
): ExecutionResult {
  if (input.length === 0) {
    return { output: "" };
  }

  const upper = settings.insertUppercaseHexNumbers;

  switch (mode) {
    case "toUtf8Hex": {
      const { text, report } = applyTextBom(input, bomMode);
      return { output: formatHexBytes(Buffer.from(text, "utf8"), upper), report };
    }
    case "fromUtf8Hex":
      return decodeWithBomMode(parseHexBytes(input), "utf-8", bomMode);
    case "toUtf16LeHex": {
      const { text, report } = applyTextBom(input, bomMode);
      return { output: formatHexBytes(Buffer.from(text, "utf16le"), upper), report };
    }
    case "fromUtf16LeHex":
      return decodeWithBomMode(parseHexBytes(input, true), "utf-16le", bomMode);
    case "toUtf16BeHex": {
      const { text, report } = applyTextBom(input, bomMode);
      const buf = Buffer.from(text, "utf16le");
      buf.swap16();
      return { output: formatHexBytes(buf, upper), report };
    }
    case "fromUtf16BeHex":
      return decodeWithBomMode(parseHexBytes(input, true), "utf-16be", bomMode);
    case "toBinaryBytes": {
      const { text, report } = applyTextBom(input, bomMode);
      const buf = Buffer.from(text, "utf8");
      return { output: Array.from(buf, (b) => b.toString(2).padStart(8, "0")).join(" "), report };
    }
    case "fromBinaryBytes": {
      const trimmed = input.trim();
      if (trimmed.length === 0) {
        return { output: "" };
      }
      const tokens = /[\s,]+/.test(trimmed)
        ? trimmed.split(/[\s,]+/).filter(Boolean)
        : (trimmed.match(/.{1,8}/g) ?? []);
      const bytes = tokens.map((token) => {
        if (!/^[01]{1,8}$/.test(token)) {
          throw new Error(`Invalid binary byte token: "${token}". Expected 1–8 bits (0 or 1).`);
        }
        return parseInt(token, 2);
      });
      return decodeWithBomMode(Buffer.from(bytes), "utf-8", bomMode);
    }
    case "toDecimalBytes": {
      const { text, report } = applyTextBom(input, bomMode);
      const buf = Buffer.from(text, "utf8");
      return { output: Array.from(buf, (b) => b.toString(10)).join(" "), report };
    }
    case "fromDecimalBytes": {
      const trimmed = input.trim();
      if (trimmed.length === 0) {
        return { output: "" };
      }
      const tokens = trimmed.split(/[\s,]+/).filter(Boolean);
      const bytes = tokens.map((token) => {
        if (!/^\d+$/.test(token)) {
          throw new Error(`Invalid decimal byte token: "${token}". Expected integer 0–255.`);
        }
        const value = Number(token);
        if (value < 0 || value > 255) {
          throw new Error(`Decimal byte out of range (0–255): "${token}".`);
        }
        return value;
      });
      return decodeWithBomMode(Buffer.from(bytes), "utf-8", bomMode);
    }
    case "toLatin1Hex":
      ensureLatin1String(input);
      return { output: formatHexBytes(Buffer.from(input, "latin1"), upper) };
    case "fromLatin1Hex":
      return { output: parseHexBytes(input).toString("latin1") };
    case "fixMojibakeLatin1ToUtf8":
      ensureLatin1String(input);
      return { output: decodeTextStrict(Buffer.from(input, "latin1"), "utf-8") };
    case "fixMojibakeUtf8ToLatin1":
      return { output: Buffer.from(input, "utf8").toString("latin1") };
  }
}
