export type SupportedCharset = "windows-1251" | "utf-8";

// Build exact WHATWG windows-1251 encode map from Node's native ICU TextDecoder (zero external deps).
const CP1251_ENCODE_MAP = new Map<number, number>();
{
  const decoder = new TextDecoder("windows-1251");
  for (let byte = 0x80; byte <= 0xff; byte++) {
    const ch = decoder.decode(Uint8Array.of(byte));
    if (ch && ch !== "\ufffd") {
      const cp = ch.codePointAt(0);
      if (cp !== undefined && !CP1251_ENCODE_MAP.has(cp)) {
        CP1251_ENCODE_MAP.set(cp, byte);
      }
    }
  }
}

const DECODER_CP1251 = new TextDecoder("windows-1251");
const DECODER_UTF8 = new TextDecoder("utf-8");

export function detectCharset(
  buf: Buffer | Uint8Array,
  contentType?: string,
  defaultCharset: SupportedCharset = "windows-1251",
): SupportedCharset {
  const ct = (contentType || "").toLowerCase();
  if (ct.includes("1251") || ct.includes("cp1251")) return "windows-1251";
  if (ct.includes("utf-8") || ct.includes("utf8")) return "utf-8";

  // Sniff leading 2 KB as latin1/ASCII for <meta charset=...> or http-equiv Content-Type
  const sliceLen = Math.min(buf.byteLength, 2048);
  const head = Buffer.from(buf.buffer, buf.byteOffset, sliceLen).toString("latin1").toLowerCase();
  if (/charset\s*=\s*["']?\s*(?:windows-1251|cp1251)/i.test(head)) return "windows-1251";
  if (/charset\s*=\s*["']?\s*utf-?8/i.test(head)) return "utf-8";

  return defaultCharset;
}

export function decodeResponseBuffer(
  buf: Buffer | Uint8Array,
  contentType?: string,
  defaultCharset: SupportedCharset = "windows-1251",
): { text: string; charset: SupportedCharset } {
  const charset = detectCharset(buf, contentType, defaultCharset);
  const text = charset === "windows-1251" ? DECODER_CP1251.decode(buf) : DECODER_UTF8.decode(buf);
  return { text, charset };
}

/**
 * Encodes a Unicode string into raw windows-1251 bytes.
 * Characters outside windows-1251 are converted to HTML numeric entities `&#<cp>;`.
 */
export function encodeCp1251Bytes(str: string): Buffer {
  const out: number[] = [];
  for (const ch of str) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x80) {
      out.push(cp);
    } else {
      const mapped = CP1251_ENCODE_MAP.get(cp);
      if (mapped !== undefined) {
        out.push(mapped);
      } else {
        const entity = `&#${cp};`;
        for (let i = 0; i < entity.length; i++) {
          out.push(entity.charCodeAt(i));
        }
      }
    }
  }
  return Buffer.from(out);
}

function isUnreservedFormAscii(cp: number): boolean {
  return (
    (cp >= 0x30 && cp <= 0x39) || // 0-9
    (cp >= 0x41 && cp <= 0x5a) || // A-Z
    (cp >= 0x61 && cp <= 0x7a) || // a-z
    cp === 0x2d || // -
    cp === 0x5f || // _
    cp === 0x2e || // .
    cp === 0x2a // *
  );
}

function pctHex(byte: number): string {
  return "%" + byte.toString(16).toUpperCase().padStart(2, "0");
}

/**
 * WHATWG-exact windows-1251 percent-encoder for query parameters and `application/x-www-form-urlencoded` bodies.
 * Non-CP1251 codepoints are converted to percent-encoded `&#<codepoint>;`.
 */
export function encodeCp1251Percent(str: string, opts?: { formPlus?: boolean }): string {
  const formPlus = opts?.formPlus ?? true;
  let out = "";
  for (const ch of str) {
    const cp = ch.codePointAt(0)!;
    if (isUnreservedFormAscii(cp)) {
      out += ch;
    } else if (cp === 0x20) {
      out += formPlus ? "+" : "%20";
    } else if (cp < 0x80) {
      out += pctHex(cp);
    } else {
      const mapped = CP1251_ENCODE_MAP.get(cp);
      if (mapped !== undefined) {
        out += pctHex(mapped);
      } else {
        const entity = `&#${cp};`;
        for (let i = 0; i < entity.length; i++) {
          const ec = entity.charCodeAt(i);
          out += isUnreservedFormAscii(ec) ? entity[i] : pctHex(ec);
        }
      }
    }
  }
  return out;
}

export type QueryParamValue = string | number | boolean | Array<string | number> | undefined;
export type QueryParamsInput = Array<[string, string | number | boolean | undefined]> | Record<string, QueryParamValue>;

function normalizeEntries(input: QueryParamsInput): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  if (Array.isArray(input)) {
    for (const [k, v] of input) {
      if (v === undefined) continue;
      entries.push([k, typeof v === "boolean" ? (v ? "1" : "0") : String(v)]);
    }
  } else {
    for (const [k, v] of Object.entries(input)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) {
        for (const item of v) {
          entries.push([k, String(item)]);
        }
      } else {
        entries.push([k, typeof v === "boolean" ? (v ? "1" : "0") : String(v)]);
      }
    }
  }
  return entries;
}

function encodeKey(key: string, keepBrackets = false): string {
  const encoded = encodeCp1251Percent(key, { formPlus: true });
  return keepBrackets ? encoded.replace(/%5B/g, "[").replace(/%5D/g, "]") : encoded;
}

export function buildCp1251Query(
  params: QueryParamsInput,
  opts?: { formPlus?: boolean; keepBrackets?: boolean },
): string {
  const formPlus = opts?.formPlus ?? true;
  const keepBrackets = opts?.keepBrackets ?? false;
  return normalizeEntries(params)
    .map(([k, v]) => `${encodeKey(k, keepBrackets)}=${encodeCp1251Percent(v, { formPlus })}`)
    .join("&");
}

export function encodeCp1251Form(params: QueryParamsInput, opts?: { keepBrackets?: boolean }): string {
  return buildCp1251Query(params, { formPlus: true, keepBrackets: opts?.keepBrackets });
}

export function buildUtf8Query(params: QueryParamsInput): string {
  const sp = new URLSearchParams();
  for (const [k, v] of normalizeEntries(params)) {
    sp.append(k, v);
  }
  return sp.toString();
}
